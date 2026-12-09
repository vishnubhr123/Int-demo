import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import type { ColDef } from 'ag-grid-community'
import { api, authHeaders, type Channel } from '../api'
import { useAuth } from '../auth'
import { dateCol, linkCol, plainCol, selectCol, tagCol, textCol } from '../components/grid/columns'
import { LpGrid, type RemoteQuery } from '../components/grid/LpGrid'
import { Drawer } from '../components/Drawer'
import { Icon } from '../components/Icon'
import { StatusTag } from '../components/Tag'
import { Tabs } from '../components/Tabs'
import { SendMessageModal } from '../components/SendMessageModal'
import { toast } from '../components/Toast'
import { ErrorText, PageHead, fmt, useAsync } from '../ui'

interface Msg { id: string; channelId: string; channelName: string; receivedAt: string; status: string; correlationId?: string; error?: string; originalMessageId?: string; metadata?: string }
interface Detail {
  message: Msg
  raw?: string
  transformed?: string
  ack?: string
  validation?: string
  destinations: { id: string; destinationName: string; status: string; attempts: number; lastError?: string; sentAt?: string; payload: string; sentContent?: string | null; response?: string | null }[]
  attachments?: { id: string; mimeType: string; size: number }[]
  holds?: { id: string; name: string; reason: string; createdBy: string; createdAt: string }[]
}

/** Opens an attachment with the sign-in token (a plain link cannot send it). */
async function openAttachment(id: string, download: boolean) {
  const res = await fetch(`/api/attachments/${id}${download ? '?download=true' : ''}`, { headers: authHeaders() })
  if (!res.ok) { toast.error('The attachment could not be opened.'); return }
  const url = URL.createObjectURL(await res.blob())
  if (download) { const a = document.createElement('a'); a.href = url; a.download = `attachment-${id.slice(0, 8)}`; a.click() } else window.open(url, '_blank', 'noopener')
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
interface Counts { all: number; byStatus: Record<string, number> }

const TAB_STATUS: Record<string, string> = { attention: 'ERROR', held: 'HELD', queued: 'QUEUED', sent: 'SENT', filtered: 'FILTERED' }
const STATUSES = ['RECEIVED', 'QUEUED', 'SENT', 'FILTERED', 'ERROR', 'HELD', 'REJECTED', 'PROCESSED']

export function Messages() {
  const { can } = useAuth()
  const [params, setParams] = useSearchParams()
  const s0 = params.get('status')
  const [tab, setTab] = useState(s0 === 'ERROR' ? 'attention' : s0 === 'QUEUED' ? 'queued' : s0 === 'SENT' ? 'sent' : s0 === 'FILTERED' ? 'filtered' : 'all')
  const [filters, setFilters] = useState(true)
  const [open, setOpen] = useState<string | null>(params.get('open'))
  const [selected, setSelected] = useState<string[]>([])
  const [reload, setReload] = useState(0)
  const [err, setErr] = useState<string | null>(null)
  const [metaKey, setMetaKey] = useState('')
  const [metaValue, setMetaValue] = useState('')
  const [metaSearch, setMetaSearch] = useState('')
  const [sending, setSending] = useState(false)
  const nav = useNavigate()
  const channels = useAsync(() => api<Channel[]>('/api/channels'), [])
  const channelId = params.get('channelId') ?? ''
  const counts = useAsync(() => api<Counts>(`/api/messages/counts${channelId ? `?channelId=${channelId}` : ''}`), [channelId, reload], 8000)
  const c = counts.data?.byStatus ?? {}

  const channelNames = (channels.data ?? []).map(x => x.name)
  const cols = useMemo<ColDef<Msg>[]>(() => [
    linkCol<Msg>({ colId: 'id', headerName: 'Message', field: 'id', filter: false, sortable: false, minWidth: 130, maxWidth: 160, flex: undefined, valueFormatter: p => String(p.value ?? '').slice(0, 8) + '…', onOpen: r => setOpen(r.id) }),
    textCol<Msg>({ colId: 'reference', headerName: 'Reference / content', field: 'correlationId', valueFormatter: p => p.value ?? '—' }),
    selectCol<Msg>({ colId: 'channel', headerName: 'Channel', field: 'channelName', options: channelNames }),
    tagCol<Msg>({ colId: 'status', headerName: 'Status', field: 'status', options: STATUSES, filter: tab === 'all' ? undefined : false }),
    dateCol<Msg>({ colId: 'received', headerName: 'Received', field: 'receivedAt', remote: true }),
    plainCol<Msg>({ colId: 'metadata', headerName: 'Metadata', sortable: false, minWidth: 160, valueGetter: p => { try { return Object.entries(JSON.parse(p.data?.metadata || '{}') as Record<string, string>).map(([k, v]) => `${k}: ${v}`).join(' · ') } catch { return '' } } }),
    plainCol<Msg>({ colId: 'error', headerName: 'Error', field: 'error', sortable: false, cellStyle: { color: '#b42318' }, minWidth: 200 }),
  ], [channelNames.join('|'), tab])  // eslint-disable-line react-hooks/exhaustive-deps

  async function fetchRows(q: RemoteQuery) {
    const qs = new URLSearchParams({ limit: String(q.end - q.start), offset: String(q.start), desc: String((q.sortDir ?? 'desc') === 'desc') })
    qs.set('sort', ['status', 'channel', 'reference', 'received'].includes(q.sortKey ?? '') ? q.sortKey! : 'received')
    const ch = channelId || (channels.data ?? []).find(x => x.name === q.filters.channel)?.id
    if (ch) qs.set('channelId', ch)
    const st = TAB_STATUS[tab] ?? q.filters.status
    if (st) qs.set('status', st)
    if (q.filters.reference) qs.set('q', q.filters.reference)
    if (metaKey.trim() && metaValue.trim()) { qs.set('metaKey', metaKey.trim()); qs.set('metaValue', metaValue.trim()) }
    const r = await api<{ total: number; items: Msg[] }>(`/api/messages?${qs}`)
    return { rows: r.items, total: r.total }
  }

  async function exportPage() {
    const r = await fetchRows({ start: 0, end: 200, filters: {} })
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`
    const csv = ['id,reference,channel,status,received,error', ...r.rows.map(m => [m.id, m.correlationId ?? '', m.channelName, m.status, m.receivedAt, m.error ?? ''].map(x => esc(String(x))).join(','))].join('\r\n')
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'messages.csv'; a.click()
    toast.info(`Exported ${r.rows.length} message(s) of ${r.total}.`)
  }
  async function reprocess(ids: string[]) {
    setErr(null)
    try {
      const r = await api<{ done: number; skipped: string[] }>('/api/messages/bulk-reprocess', { body: { ids } })
      toast[r.skipped.length ? 'warning' : 'success'](`${r.done} message(s) reprocessed.${r.skipped.length ? ' Skipped: ' + r.skipped.join('; ') : ''}`)
      setReload(x => x + 1)
    } catch (e) { setErr((e as Error).message) }
  }

  return (
    <>
      <PageHead title="Messages">
        {channelId && <button onClick={() => { const p = new URLSearchParams(params); p.delete('channelId'); setParams(p) }}>Showing one channel · show all ×</button>}
        {can('Editor') && <button className="primary" onClick={() => setSending(true)}>Send message</button>}
        <button onClick={() => nav(`/message-browser${channelId ? `?channelId=${channelId}` : ''}`)} title="Each message with its connectors and their raw, sent and response content">Browser view</button>
        <button onClick={() => setReload(x => x + 1)}><Icon name="refresh" size={15} /> Refresh</button>
        <button onClick={exportPage}><Icon name="download" size={15} /> Export CSV</button>
      </PageHead>
      <form className="meta-search row" onSubmit={e => { e.preventDefault(); setMetaSearch(`${metaKey}=${metaValue}`) }} data-testid="meta-search">
        <span className="small muted">Find by a metadata column</span>
        <input value={metaKey} onChange={e => setMetaKey(e.target.value)} placeholder="column, e.g. mrn" aria-label="Metadata column" style={{ width: 160 }} />
        <input value={metaValue} onChange={e => setMetaValue(e.target.value)} placeholder="value" aria-label="Metadata value" style={{ width: 180 }} />
        <button className="sm">Find</button>{metaSearch && metaSearch !== '=' && <button type="button" className="sm" onClick={() => { setMetaKey(''); setMetaValue(''); setMetaSearch('') }}>Clear</button>}
      </form>
      <Tabs active={tab} onChange={k => { setTab(k); setSelected([]) }} filtersOn={filters} onToggleFilters={() => setFilters(f => !f)}
        tabs={[{ key: 'all', label: 'All Messages', count: counts.data?.all ?? null }, { key: 'attention', label: 'Needs Attention', count: c.ERROR ?? 0 }, { key: 'held', label: 'Held', count: c.HELD ?? 0 },
          { key: 'queued', label: 'Queued', count: (c.QUEUED ?? 0) + (c.RECEIVED ?? 0) }, { key: 'sent', label: 'Sent', count: c.SENT ?? 0 }, { key: 'filtered', label: 'Filtered', count: c.FILTERED ?? 0 }]} />
      {(selected.length > 0 || err) && (
        <div className="grid-toolbar">
          {selected.length > 0 && <><span className="sel-info">{selected.length} selected</span>{can('Editor') && <button className="primary sm" onClick={() => reprocess(selected)}>Reprocess selected</button>}</>}
          <ErrorText error={err} />
        </div>
      )}
      <LpGrid<Msg> columns={cols} fetchRows={fetchRows} queryKey={`${tab}|${channelId}|${reload}|${metaSearch}`} pollMs={8000} rowId={r => r.id}
        showFilters={filters} selectable onSelectionChange={setSelected} onRowClick={r => setOpen(r.id)} storageKey="messages" onError={setErr}
        rowActions={() => [
          { label: 'Open details', icon: 'messages', onClick: x => setOpen(x.id) },
          { label: 'Reprocess', icon: 'refresh', hidden: !can('Editor'), onClick: x => reprocess([x.id]) },
        ]}
        empty={{ title: 'No messages match', text: 'Change the tab or the filters.' }} />
      {open && <MessageDrawer id={open} onClose={() => setOpen(null)} onChange={() => setReload(x => x + 1)} />}
      {sending && <SendMessageModal channelId={channelId || undefined} onClose={() => { setSending(false); setReload(x => x + 1) }} onOpen={(id, ch) => nav(`/message-browser?channelId=${ch}&open=${id}`)} />}
    </>
  )
}

function MessageDrawer({ id, onClose, onChange }: { id: string; onClose: () => void; onChange: () => void }) {
  const { can } = useAuth()
  const [current, setCurrent] = useState(id)
  const d = useAsync(() => api<Detail>(`/api/messages/${current}`), [current], 4000)
  const [error, setError] = useState<string | null>(null)
  const [explained, setExplained] = useState<string | null>(null)

  async function explain() {
    setError(null)
    try { setExplained((await api<{ text: string }>('/api/ai/explain-error', { body: { messageId: current } })).text) } catch (e) { setError((e as Error).message) }
  }
  async function resend(destId: string) {
    setError(null)
    try { await api(`/api/messages/${current}/destinations/${destId}/resend`, { method: 'POST' }); toast.success('Queued to be sent again.'); d.reload(); onChange() } catch (e) { setError((e as Error).message) }
  }
  async function reprocess() {
    setError(null)
    try { const r = await api<{ messageId: string }>(`/api/messages/${current}/reprocess`, { method: 'POST' }); toast.success('Message reprocessed. Showing the new copy.'); onChange(); setCurrent(r.messageId); setExplained(null) } catch (e) { setError((e as Error).message) }
  }

  return (
    <Drawer title={<>Message {d.data && <StatusTag status={d.data.message.status} />}</>} onClose={onClose}
      actions={can('Editor') && d.data ? <button onClick={reprocess}>Reprocess from original</button> : undefined}>
      <ErrorText error={error ?? d.error} />
      {d.data && (
        <div className="stack">
          <div className="small muted">{d.data.message.channelName} · {fmt(d.data.message.receivedAt)} · {d.data.message.id}</div>
          {(d.data.holds?.length ?? 0) > 0 && <div className="notice" data-testid="message-holds">Under legal hold: {d.data.holds!.map(h => `${h.name} (${h.reason})`).join('; ')}. It is kept whatever the retention settings say.</div>}
          {d.data.message.originalMessageId && <div className="small"><a href="#" onClick={e => { e.preventDefault(); setCurrent(d.data!.message.originalMessageId!) }}>Reprocessed from an earlier message</a></div>}
          {(d.data.message.error || d.data.destinations.some(x => x.lastError)) && can('Editor') && <div><button className="sm" onClick={explain}>Explain this error</button></div>}
          {explained && <div className="notice" style={{ whiteSpace: 'pre-wrap' }}>{explained}</div>}
          {d.data.message.error && <div className="error pre" data-testid="message-error">{d.data.message.error}</div>}
          {d.data.validation && <details open><summary>What is wrong with the file</summary><pre className="log">{d.data.validation}</pre></details>}
          {d.data.ack && <details><summary>Acknowledgment prepared for the sender</summary><pre className="log">{d.data.ack}</pre></details>}
          <AttachmentPanel id={current} raw={d.data.raw} />
          <OncareInvoices json={d.data.transformed} />
          <div className="grid2">
            <div><h4>Original</h4><pre className="log tall">{d.data.raw}</pre></div>
            <div><h4>After transformation</h4><pre className="log tall">{d.data.transformed ?? '(none)'}</pre></div>
          </div>
          <h4>Destinations</h4>
          <table>
            <thead><tr><th>Name</th><th>Status</th><th className="num">Attempts</th><th>Last error</th><th></th></tr></thead>
            <tbody>
              {d.data.destinations.map(x => (
                <tr key={x.id}><td>{x.destinationName}</td><td><StatusTag status={x.status} /></td><td className="num">{x.attempts}</td>
                  <td className="small bad-text error-cell" title={x.lastError ?? ''}>{x.lastError}</td>
                  <td>{can('Editor') && ['ERROR', 'SENT', 'RETRY'].includes(x.status) && <button className="sm" onClick={() => resend(x.id)}>Send again</button>}</td></tr>
              ))}
            </tbody>
          </table>
          {/* what each destination really wrote or sent: its File content template (for example a corrected invoice from the channel map), or the message */}
          {d.data.destinations.map(x => (
            <details key={'sent-' + x.id} open={!!x.sentContent} data-testid="dest-sent"><summary>What {x.destinationName} sent{x.sentContent ? ' (built by its File content template)' : ''}</summary><pre className="log">{x.sentContent ?? x.payload}</pre></details>
          ))}
          {d.data.destinations.filter(x => x.response).map(x => (
            <details key={x.id} data-testid="dest-response"><summary>What {x.destinationName} answered</summary><pre className="log">{x.response}</pre></details>
          ))}
          {(d.data.attachments?.length ?? 0) > 0 && <div data-testid="attachments">
            <h4>Attachments</h4>
            <p className="small muted">Taken out of the message when it arrived; the message shows ${'{'}ATTACH:…{'}'} in their place.</p>
            <table className="dense"><thead><tr><th>Type</th><th className="num">Size</th><th></th></tr></thead><tbody>
              {d.data.attachments!.map(a => <tr key={a.id}><td>{a.mimeType}</td><td className="num">{a.size.toLocaleString()} characters</td>
                <td className="row"><button className="sm" onClick={() => openAttachment(a.id, false)}>Open</button><button className="sm" onClick={() => openAttachment(a.id, true)}>Download</button></td></tr>)}
            </tbody></table>
          </div>}
        </div>
      )}
    </Drawer>
  )
}

interface DicomTagView { tag: string; name: string; vr: string; value: string }
interface AttachmentView { kind: 'text' | 'dicom' | 'image' | 'pdf'; mime?: string; previewPng?: string | null; tags?: DicomTagView[]; note?: string | null; width?: number | null; height?: number | null; frames?: number | null }

/** Shows binary message content kept as Base64: pictures, PDF files, and DICOM tags with a picture of the image. */
function AttachmentPanel({ id, raw }: { id: string; raw?: string | null }) {
  const v = useAsync(() => api<AttachmentView>(`/api/messages/${id}/view?part=raw`), [id])
  const [filter, setFilter] = useState('')
  if (!v.data || v.data.kind === 'text') return null
  const a = v.data
  function download() {
    const bin = atob((raw ?? '').replace(/\s/g, ''))
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    const url = URL.createObjectURL(new Blob([bytes], { type: a.mime ?? 'application/octet-stream' }))
    if (a.kind === 'pdf') window.open(url, '_blank', 'noopener')
    else { const l = document.createElement('a'); l.href = url; l.download = `${id}.${a.kind === 'dicom' ? 'dcm' : (a.mime ?? 'x/bin').split('/')[1]}`; l.click() }
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  }
  const tags = (a.tags ?? []).filter(t => !filter || `${t.tag} ${t.name} ${t.value}`.toLowerCase().includes(filter.toLowerCase()))
  return (
    <div className="card stack attachment" data-testid="attachment">
      <div className="row between">
        <h4 style={{ margin: 0 }}>{a.kind === 'dicom' ? 'DICOM image' : a.kind === 'pdf' ? 'PDF document' : 'Picture'}
          {a.width ? <span className="muted small"> · {a.width} × {a.height}{a.frames && a.frames > 1 ? ` · ${a.frames} frames` : ''}</span> : null}</h4>
        <button className="sm" onClick={download}>{a.kind === 'pdf' ? 'Open PDF' : 'Download file'}</button>
      </div>
      {a.note && <p className="small muted">{a.note}</p>}
      {a.kind === 'image' && raw && <img className="attachment-img" alt="Message content" src={`data:${a.mime};base64,${raw.replace(/\s/g, '')}`} />}
      {a.kind === 'dicom' && a.previewPng && <img className="attachment-img dicom" alt="DICOM image, first frame" src={`data:image/png;base64,${a.previewPng}`} />}
      {a.kind === 'dicom' && (a.tags?.length ?? 0) > 0 && (
        <details open>
          <summary>Tags ({a.tags!.length})</summary>
          <input className="sm" placeholder="Find a tag, name or value" value={filter} onChange={e => setFilter(e.target.value)} aria-label="Find a DICOM tag" style={{ margin: '6px 0', maxWidth: 320 }} />
          <div className="table-scroll" style={{ maxHeight: 320 }}>
            <table className="dense">
              <thead><tr><th>Tag</th><th>Name</th><th>VR</th><th>Value</th></tr></thead>
              <tbody>{tags.map(t => <tr key={t.tag + t.name}><td className="mono small">{t.tag}</td><td className="small">{t.name}</td><td className="small muted">{t.vr}</td><td className="small">{t.value}</td></tr>)}</tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  )
}

interface OncareInvoice { invoiceNumber?: string; facilityName?: string; poNumber?: string; totalAmount?: number; netAmount?: number; otherChargesAmount?: number; balanced?: boolean; problems?: string[]; lines?: unknown[] }
/** When the channel uses an OnCare invoice rule, show the invoices it produced instead of making people read JSON. */
function OncareInvoices({ json }: { json?: string | null }) {
  const doc = useMemo(() => {
    if (!json || !json.includes('"ruleTitle"')) return null
    try { const j = JSON.parse(json); return Array.isArray(j?.invoices) ? j as { ruleTitle: string; invoices: OncareInvoice[] } : null } catch { return null }
  }, [json])
  if (!doc) return null
  const money = (n?: number) => (n == null ? '-' : n.toFixed(2))
  return (
    <div className="card stack" data-testid="oncare-invoices">
      <h4 style={{ margin: 0 }}>OnCare invoices <span className="muted small">· {doc.ruleTitle}</span></h4>
      <table className="dense">
        <thead><tr><th>Invoice</th><th>Facility</th><th>PO</th><th className="num">Lines</th><th className="num">Charges</th><th className="num">Total</th><th>Balance</th></tr></thead>
        <tbody>{doc.invoices.map((i, n) => (
          <tr key={n}><td>{i.invoiceNumber}</td><td className="small">{i.facilityName}</td><td className="small">{i.poNumber}</td>
            <td className="num">{money(i.netAmount)}</td><td className="num">{money(i.otherChargesAmount)}</td><td className="num"><b>{money(i.totalAmount)}</b></td>
            <td>{i.balanced ? <span className="pill good">Balances</span> : <span className="pill bad" title={(i.problems ?? []).join('\n')}>Does not balance</span>}</td></tr>
        ))}</tbody>
      </table>
      {doc.invoices.some(i => !i.balanced) && <ul className="small bad-text">{doc.invoices.flatMap(i => i.problems ?? []).map(p => <li key={p}>{p}</li>)}</ul>}
    </div>
  )
}
