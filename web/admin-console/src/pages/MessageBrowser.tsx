import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api, authHeaders, type Channel } from '../api'
import { useAuth } from '../auth'
import { ContentView, download } from '../components/MessageContent'
import { SendMessageModal } from '../components/SendMessageModal'
import { StatusTag } from '../components/Tag'
import { toast } from '../components/Toast'
import { ErrorText, PageHead, fmt, useAsync } from '../ui'

interface Msg { id: string; channelId: string; channelName: string; receivedAt: string; processedAt?: string | null; status: string; correlationId?: string | null; error?: string | null; sourceMap: string; originalMessageId?: string | null }
interface Conn { id: string; messageId: string; destinationName: string; status: string; attempts: number; lastError?: string | null; sentAt?: string | null; createdAt?: string | null }
interface ListResult { total: number; items: Msg[]; connectors: Record<string, Conn[]> }
interface Dest { id: string; destinationName: string; status: string; attempts: number; lastError?: string | null; sentAt?: string | null; payload: string; sentContent?: string | null; sentName?: string | null; response?: string | null; map?: string | null; createdAt?: string | null }
interface Detail { message: Msg; raw?: string | null; transformed?: string | null; ack?: string | null; validation?: string | null; destinations: Dest[] }

const STATUSES = ['RECEIVED', 'QUEUED', 'SENT', 'FILTERED', 'ERROR', 'HELD', 'REJECTED', 'PROCESSED']
const RANGES: [string, string][] = [['today', 'Today'], ['hour', 'Last hour'], ['24h', 'Last 24 hours'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['all', 'Any time'], ['custom', 'Custom']]

function rangeOf(range: string, from: string, to: string): { from?: string; to?: string } {
  const now = new Date()
  switch (range) {
    case 'today': { const d = new Date(now); d.setHours(0, 0, 0, 0); return { from: d.toISOString() } }
    case 'hour': return { from: new Date(now.getTime() - 3600e3).toISOString() }
    case '24h': return { from: new Date(now.getTime() - 86400e3).toISOString() }
    case '7d': return { from: new Date(now.getTime() - 7 * 86400e3).toISOString() }
    case '30d': return { from: new Date(now.getTime() - 30 * 86400e3).toISOString() }
    case 'custom': return { from: from ? new Date(from).toISOString() : undefined, to: to ? new Date(to).toISOString() : undefined }
    default: return {}
  }
}

const parseMap = (s?: string | null): [string, string][] => { try { return Object.entries(JSON.parse(s || '{}') as Record<string, unknown>).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]) } catch { return [] } }

/** Mirth-style channel messages: each message with its connectors, and the raw, transformed, sent and response content of the one you pick. */
export function MessageBrowser() {
  const { can } = useAuth()
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const channels = useAsync(() => api<Channel[]>('/api/channels'), [])
  const channelId = params.get('channelId') ?? ''
  const [range, setRange] = useState(params.get('range') ?? 'today')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [text, setText] = useState('')
  const [statuses, setStatuses] = useState<string[]>([])
  const [pageSize, setPageSize] = useState(20)
  const [page, setPage] = useState(0)
  const [query, setQuery] = useState(0)
  const [auto, setAuto] = useState(true)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [sel, setSel] = useState<{ messageId: string; conn: string } | null>(params.get('open') ? { messageId: params.get('open')!, conn: 'source' } : null)
  const [sending, setSending] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const qs = useMemo(() => {
    const q = new URLSearchParams({ connectors: 'true', limit: String(pageSize), offset: String(page * pageSize), sort: 'received', desc: 'true' })
    if (channelId) q.set('channelId', channelId)
    if (statuses.length) q.set('status', statuses.join(','))
    if (text.trim()) q.set('q', text.trim())
    const r = rangeOf(range, from, to)
    if (r.from) q.set('from', r.from)
    if (r.to) q.set('to', r.to)
    return q.toString()
  }, [channelId, statuses, range, pageSize, page, query])  // eslint-disable-line react-hooks/exhaustive-deps
  const list = useAsync(() => api<ListResult>(`/api/messages?${qs}`), [qs], auto ? 10000 : undefined)
  const detail = useAsync(() => (sel ? api<Detail>(`/api/messages/${sel.messageId}`) : Promise.resolve(null)), [sel?.messageId], auto ? 10000 : undefined)
  const total = list.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / pageSize))

  // the first message opens by itself, so there is always something to read
  useEffect(() => { if (!sel && list.data?.items.length) setSel({ messageId: list.data.items[0].id, conn: 'source' }) }, [list.data, sel])

  function setChannel(id: string) { const p = new URLSearchParams(params); if (id) p.set('channelId', id); else p.delete('channelId'); p.delete('open'); setParams(p); setPage(0); setSel(null) }
  function search() { setPage(0); setQuery(x => x + 1); setSel(null) }
  function reset() { setRange('today'); setFrom(''); setTo(''); setText(''); setStatuses([]); setPage(0); setQuery(x => x + 1); setSel(null) }
  const toggleStatus = (s: string) => setStatuses(v => (v.includes(s) ? v.filter(x => x !== s) : [...v, s]))

  async function exportResults() {
    setErr(null)
    try {
      const q = new URLSearchParams(qs); q.delete('connectors'); q.delete('offset'); q.set('limit', '200')
      const res = await fetch(`/api/messages/export?${q}`, { headers: authHeaders() })
      if (!res.ok) throw new Error(`Export failed (${res.status}).`)
      const blob = await res.blob()
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `messages-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '')}.json`; a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
      toast.success(`Exported ${Math.min(total, 200)} message(s). Import them with Send message.`)
    } catch (e) { setErr((e as Error).message) }
  }
  async function reprocess(id: string) {
    setErr(null)
    try { const r = await api<{ messageId: string }>(`/api/messages/${id}/reprocess`, { method: 'POST' }); toast.success('Reprocessed. Showing the new message.'); setSel({ messageId: r.messageId, conn: 'source' }); list.reload() } catch (e) { setErr((e as Error).message) }
  }
  async function resend(messageId: string, destId: string) {
    setErr(null)
    try { await api(`/api/messages/${messageId}/destinations/${destId}/resend`, { method: 'POST' }); toast.success('Queued to be sent again.'); detail.reload(); list.reload() } catch (e) { setErr((e as Error).message) }
  }

  const channelName = (channels.data ?? []).find(c => c.id === channelId)?.name
  return (
    <>
      <PageHead title={channelName ? `Channel messages · ${channelName}` : 'Message browser'}>
        {can('Editor') && <button className="primary" onClick={() => setSending(true)} data-testid="mb-send">Send message</button>}
        {can('Editor') && <button onClick={exportResults} title="Download the messages of this search (up to 200) with their content; Send message can import the file again">Export</button>}
        <button onClick={() => { list.reload(); detail.reload() }}>Refresh</button>
        <button onClick={() => nav(`/messages${channelId ? `?channelId=${channelId}` : ''}`)}>Table view</button>
      </PageHead>

      <form className="card mb-filters" onSubmit={e => { e.preventDefault(); search() }} data-testid="mb-filters">
        <label className="mb-f"><span>Channel</span>
          <select value={channelId} onChange={e => setChannel(e.target.value)} aria-label="Channel">
            <option value="">All channels</option>
            {(channels.data ?? []).slice().sort((a, b) => a.name.localeCompare(b.name)).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="mb-f"><span>When</span>
          <select value={range} onChange={e => { setRange(e.target.value); setPage(0); setSel(null) }} aria-label="When">
            {RANGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        {range === 'custom' && <>
          <label className="mb-f"><span>From</span><input type="datetime-local" value={from} onChange={e => setFrom(e.target.value)} aria-label="From" /></label>
          <label className="mb-f"><span>To</span><input type="datetime-local" value={to} onChange={e => setTo(e.target.value)} aria-label="To" /></label>
        </>}
        <label className="mb-f grow"><span>Text in the message, reference or message id</span>
          <input value={text} onChange={e => setText(e.target.value)} placeholder="for example a PO number" aria-label="Text search" />
        </label>
        <label className="mb-f"><span>Page size</span>
          <select value={pageSize} onChange={e => { setPageSize(Number(e.target.value)); setPage(0) }} aria-label="Page size">{[20, 50, 100, 200].map(n => <option key={n}>{n}</option>)}</select>
        </label>
        <div className="mb-f"><span>&nbsp;</span><div className="row"><button className="primary sm" type="submit">Search</button><button className="sm" type="button" onClick={reset}>Reset</button></div></div>
        <div className="mb-statuses">
          {STATUSES.map(s => <label key={s} className="check small st"><input type="checkbox" checked={statuses.includes(s)} onChange={() => { toggleStatus(s); setPage(0); setSel(null) }} /> {s.toLowerCase()}</label>)}
          <span style={{ flex: 1 }} />
          <label className="check small"><input type="checkbox" checked={auto} onChange={e => setAuto(e.target.checked)} /> Refresh every 10 s</label>
        </div>
      </form>

      <div className="row between mb-paging mb-wrap">
        <span className="small muted">{list.loading && !list.data ? 'Loading…' : `${total.toLocaleString()} message(s) · page ${page + 1} of ${pages}`}</span>
        <div className="row">
          <button className="sm" disabled={page === 0} onClick={() => { setPage(p => p - 1); setSel(null) }}>‹ Previous</button>
          <button className="sm" disabled={page + 1 >= pages} onClick={() => { setPage(p => p + 1); setSel(null) }}>Next ›</button>
        </div>
      </div>
      <ErrorText error={err ?? list.error} />

      <div className="mb-split">
        <div className="table-scroll mb-list" data-testid="mb-list">
          <table className="dense mb-table">
            <thead><tr><th style={{ width: 28 }}></th><th>Message</th><th>Connector</th><th>Status</th><th>Received</th><th>Response / sent</th><th>Errors</th><th>Reference</th>{!channelId && <th>Channel</th>}</tr></thead>
            <tbody>
              {(list.data?.items ?? []).map(m => {
                const conns = list.data?.connectors[m.id] ?? []
                const open = !collapsed.has(m.id)
                const isSel = (c: string) => sel?.messageId === m.id && sel.conn === c
                return [
                  <tr key={m.id} className={`mb-src ${isSel('source') ? 'sel' : ''}`} onClick={() => setSel({ messageId: m.id, conn: 'source' })}>
                    <td><button type="button" className="mb-tw" aria-label={open ? 'Collapse' : 'Expand'} onClick={e => { e.stopPropagation(); setCollapsed(s => { const n = new Set(s); if (n.has(m.id)) n.delete(m.id); else n.add(m.id); return n }) }}>{conns.length ? (open ? '▾' : '▸') : ''}</button></td>
                    <td className="mono small" title={m.id}>{m.id.slice(0, 8)}</td>
                    <td><b>Source</b>{m.originalMessageId && <span className="pill sm" title="Reprocessed from an earlier message">reprocessed</span>}</td>
                    <td><StatusTag status={m.status} /></td>
                    <td className="small">{fmt(m.receivedAt)}</td>
                    <td className="small">{fmt(m.processedAt)}</td>
                    <td className="small bad-text">{m.error ? '⚠' : ''}</td>
                    <td className="small mb-ref">{m.correlationId ?? parseMap(m.sourceMap).find(([k]) => k === 'filename' || k === 'originalFilename')?.[1] ?? ''}</td>
                    {!channelId && <td className="small">{m.channelName}</td>}
                  </tr>,
                  ...(open ? conns.map(c => (
                    <tr key={c.id} className={`mb-dst ${isSel(c.id) ? 'sel' : ''}`} onClick={() => setSel({ messageId: m.id, conn: c.id })}>
                      <td></td><td></td>
                      <td className="mb-indent">{c.destinationName}</td>
                      <td><StatusTag status={c.status} />{c.attempts > 1 && <span className="small muted"> ×{c.attempts}</span>}</td>
                      <td className="small">{fmt(c.createdAt)}</td>
                      <td className="small">{fmt(c.sentAt)}</td>
                      <td className="small bad-text" title={c.lastError ?? ''}>{c.lastError ? '⚠' : ''}</td>
                      <td></td>{!channelId && <td></td>}
                    </tr>
                  )) : []),
                ]
              })}
              {list.data && list.data.items.length === 0 && <tr><td colSpan={9} className="mb-empty">No messages for these filters. {range === 'today' && <button className="lp-link" type="button" onClick={() => { setRange('7d'); setSel(null) }}>Show the last 7 days</button>}</td></tr>}
            </tbody>
          </table>
        </div>

        <div className="card mb-detail" data-testid="mb-detail">
          {!sel && <div className="mb-empty">Pick a message or a connector above.</div>}
          {sel && detail.data && detail.data.message.id === sel.messageId && (
            <ConnectorDetail d={detail.data} conn={sel.conn} highlight={text}
              onConn={c => setSel({ messageId: sel.messageId, conn: c })}
              onReprocess={can('Editor') ? () => reprocess(sel.messageId) : undefined}
              onResend={can('Editor') ? destId => resend(sel.messageId, destId) : undefined} />
          )}
          {sel && detail.error && <ErrorText error={detail.error} />}
        </div>
      </div>

      {sending && <SendMessageModal channelId={channelId || undefined} channelName={channelName} onClose={() => setSending(false)}
        onOpen={(id, ch) => { setSending(false); const p = new URLSearchParams(params); p.set('channelId', ch); p.set('open', id); setParams(p); setRange('today'); setSel({ messageId: id, conn: 'source' }); setPage(0); setQuery(x => x + 1) }} />}
    </>
  )
}

type TabKey = 'raw' | 'transformed' | 'response' | 'sent' | 'dresponse' | 'maps' | 'errors' | 'validation'

function ConnectorDetail({ d, conn, highlight, onConn, onReprocess, onResend }: {
  d: Detail; conn: string; highlight?: string; onConn: (c: string) => void; onReprocess?: () => void; onResend?: (destId: string) => void
}) {
  const dest = conn === 'source' ? undefined : d.destinations.find(x => x.id === conn)
  const errors = dest ? dest.lastError : d.message.error
  const tabs: [TabKey, string][] = dest
    ? [['sent', 'Sent'], ['dresponse', 'Response'], ['maps', 'Maps'], ['errors', `Errors${errors ? ' ⚠' : ''}`]]
    : [['raw', 'Raw'], ['transformed', 'Transformed'], ['response', 'Response'], ...(d.validation ? [['validation', 'Validation'] as [TabKey, string]] : []), ['maps', 'Maps'], ['errors', `Errors${errors ? ' ⚠' : ''}`]]
  const [tab, setTab] = useState<TabKey>(dest ? 'sent' : 'raw')
  useEffect(() => { setTab(t => (tabs.some(([k]) => k === t) ? t : tabs[0][0])) }, [conn])  // eslint-disable-line react-hooks/exhaustive-deps
  const active = tabs.some(([k]) => k === tab) ? tab : tabs[0][0]
  const base = `${d.message.channelName}-${d.message.id.slice(0, 8)}-${dest ? dest.destinationName.replace(/\W+/g, '_') : 'source'}`

  return (
    <div className="stack">
      <div className="row between mb-wrap">
        <div className="row mb-wrap">
          <select value={conn} onChange={e => onConn(e.target.value)} aria-label="Connector">
            <option value="source">Source</option>
            {d.destinations.map(x => <option key={x.id} value={x.id}>{x.destinationName}</option>)}
          </select>
          <StatusTag status={dest ? dest.status : d.message.status} />
          <span className="small muted">{d.message.channelName} · {fmt(d.message.receivedAt)} · <span className="mono">{d.message.id}</span></span>
        </div>
        <div className="row">
          {!dest && onReprocess && <button className="sm" onClick={onReprocess}>Reprocess</button>}
          {dest && onResend && ['ERROR', 'SENT', 'RETRY'].includes(dest.status) && <button className="sm" onClick={() => onResend(dest.id)}>Send again</button>}
        </div>
      </div>
      <div className="mb-tabs" role="tablist">
        {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={active === k} className={active === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {active === 'raw' && <ContentView text={d.raw} name={base + '-raw'} highlight={highlight} />}
      {active === 'transformed' && <ContentView text={d.transformed} name={base + '-transformed'} highlight={highlight} empty="Not transformed (the message was filtered, failed, or the channel has no transformer)." />}
      {active === 'response' && <ContentView text={d.ack} name={base + '-response'} empty="The source sent no response or acknowledgment for this message." />}
      {active === 'validation' && <ContentView text={d.validation} name={base + '-validation'} />}
      {active === 'sent' && dest && <ContentView text={dest.sentContent ?? dest.payload} name={base + '-sent'} fileName={dest.sentName} asWritten={!!dest.sentName} highlight={highlight} empty={dest.status === 'FILTERED' ? 'Filtered: this destination did not send the message.' : 'Nothing sent yet.'} />}
      {active === 'dresponse' && dest && <ContentView text={dest.response} name={base + '-response'} empty="The destination's system gave no answer (or it was not kept)." />}
      {active === 'maps' && <MapsView rows={dest ? parseMap(dest.map) : parseMap(d.message.sourceMap)} title={dest ? 'Channel map when this destination was queued' : 'Source map'} />}
      {active === 'errors' && (errors ? <pre className="log mb-err">{errors}</pre> : <div className="mb-empty">No errors.</div>)}
      {dest && <div className="small muted">Queued {fmt(dest.createdAt)}{dest.sentAt ? ` · sent ${fmt(dest.sentAt)}` : ''} · {dest.attempts} attempt(s)</div>}
    </div>
  )
}

function MapsView({ rows, title }: { rows: [string, string][]; title: string }) {
  const [open, setOpen] = useState<string | null>(null)
  if (rows.length === 0) return <div className="mb-empty">{title}: empty.</div>
  // a value that holds a file (X12, EDIFACT, HL7, XML, JSON or several lines) can be opened and downloaded; a map value that
  // looks like a file name (for example outFile next to outInvoice) is used as its name
  const names = rows.filter(([, v]) => /^[\w.\-]+\.[A-Za-z0-9]{2,5}$/.test(v)).map(([, v]) => v)
  const isFile = (v: string) => v.length > 40 && (/^(ISA|UNA|UNB|MSH)/.test(v.trimStart()) || /^[<{[]/.test(v.trimStart()) || v.includes('\n'))
  const nameFor = (k: string, v: string) => {
    const kind = /^(ISA|UNA|UNB)/.test(v.trimStart()) ? 'edi' : v.trimStart().startsWith('MSH') ? 'hl7' : v.trimStart().startsWith('<') ? 'xml' : /^[{[]/.test(v.trimStart()) ? 'json' : 'txt'
    const stem = k.replace(/^(out|ack)?/i, '').toLowerCase()
    return names.find(n => stem && n.toLowerCase().includes(stem)) ?? names.find(n => n.toLowerCase().includes(k.replace(/\d+$/, '').toLowerCase().slice(0, 3))) ?? `${k}.${kind}`
  }
  return (
    <div className="stack">
      <div className="table-scroll" style={{ maxHeight: 360 }}>
        <table className="dense"><caption className="small muted" style={{ textAlign: 'left' }}>{title}</caption>
          <thead><tr><th>Name</th><th>Value</th><th></th></tr></thead>
          <tbody>{rows.map(([k, v]) => <tr key={k} data-testid={`map-${k}`}><td className="mono small">{k}</td><td className="small mb-val">{v}</td>
            <td className="row" style={{ flexWrap: 'nowrap' }}>{isFile(v) && <>
              <button className="sm" onClick={() => setOpen(open === k ? null : k)}>{open === k ? 'Close' : 'View'}</button>
              <button className="sm" onClick={() => download(v, nameFor(k, v))}>Download</button></>}</td></tr>)}</tbody>
        </table>
      </div>
      {open && <ContentView text={rows.find(([k]) => k === open)?.[1]} name={open} fileName={nameFor(open, rows.find(([k]) => k === open)?.[1] ?? '')} asWritten />}
    </div>
  )
}
