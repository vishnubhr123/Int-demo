import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, type Channel } from '../api'
import { useAuth } from '../auth'
import { Icon } from '../components/Icon'
import { DataGrid, Tabs, initialGrid, type Col, type GridState } from '../components/DataGrid'
import { Badge, ErrorText, Modal, PageHead, fmt, useAsync } from '../ui'

interface Msg { id: string; channelId: string; channelName: string; receivedAt: string; status: string; correlationId?: string; error?: string; originalMessageId?: string }
interface Detail {
  message: Msg
  raw?: string
  transformed?: string
  ack?: string
  validation?: string
  destinations: { id: string; destinationName: string; status: string; attempts: number; lastError?: string; sentAt?: string; payload: string }[]
}
interface Counts { all: number; byStatus: Record<string, number> }

const TAB_STATUS: Record<string, string> = { attention: 'ERROR', queued: 'QUEUED', sent: 'SENT', filtered: 'FILTERED' }
const SORT_KEYS: Record<string, string> = { received: 'received', status: 'status', channel: 'channel', reference: 'reference' }

export function Messages() {
  const { can } = useAuth()
  const [params, setParams] = useSearchParams()
  const initialStatus = params.get('status')
  const [tab, setTab] = useState(initialStatus === 'ERROR' ? 'attention' : initialStatus === 'QUEUED' ? 'queued' : initialStatus === 'SENT' ? 'sent' : initialStatus === 'FILTERED' ? 'filtered' : 'all')
  const [grid, setGrid] = useState<GridState>({ ...initialGrid(20), sortKey: 'received', sortDir: 'desc' })
  const [filters, setFilters] = useState(true)
  const [open, setOpen] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [info, setInfo] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const channels = useAsync(() => api<Channel[]>('/api/channels'), [])

  const channelId = params.get('channelId') ?? channels.data?.find(c => c.name === grid.filters.channel)?.id ?? ''
  const status = TAB_STATUS[tab] ?? grid.filters.status ?? ''
  const qs = new URLSearchParams({ limit: String(grid.size), offset: String((grid.page - 1) * grid.size), desc: String(grid.sortDir === 'desc') })
  if (grid.sortKey && SORT_KEYS[grid.sortKey]) qs.set('sort', SORT_KEYS[grid.sortKey])
  if (channelId) qs.set('channelId', channelId)
  if (status) qs.set('status', status)
  if (grid.filters.reference) qs.set('q', grid.filters.reference)
  const dep = JSON.stringify([qs.toString()])
  const list = useAsync(() => api<{ total: number; items: Msg[] }>(`/api/messages?${qs}`), [dep], 5000)
  const counts = useAsync(() => api<Counts>(`/api/messages/counts${channelId ? `?channelId=${channelId}` : ''}`), [channelId], 8000)
  const c = counts.data?.byStatus ?? {}

  const cols: Col<Msg>[] = useMemo(() => [
    { key: 'id', header: 'Message', width: 150, render: r => <a href="#" className="idlink" onClick={e => { e.preventDefault(); e.stopPropagation(); setOpen(r.id) }}>{r.id.slice(0, 8)}…</a> },
    { key: 'reference', header: 'Reference / content', width: 220, filter: 'text' as const, render: r => r.correlationId ?? <span className="muted">—</span> },
    { key: 'channel', header: 'Channel', filter: { options: (channels.data ?? []).map(x => x.name) }, render: r => r.channelName },
    { key: 'status', header: 'Status', filter: tab === 'all' ? { options: ['RECEIVED', 'QUEUED', 'SENT', 'FILTERED', 'ERROR', 'PROCESSED'] } : undefined, render: r => <Badge status={r.status} /> },
    { key: 'received', header: 'Received', render: r => <span className="small">{fmt(r.receivedAt)}</span> },
    { key: 'error', header: 'Error', hidden: false, render: r => <span className="small bad-text">{r.error}</span> },
  ], [channels.data, tab])

  function exportCsv() {
    const rows = list.data?.items ?? []
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`
    const csv = ['id,reference,channel,status,received,error', ...rows.map(r => [r.id, r.correlationId ?? '', r.channelName, r.status, r.receivedAt, r.error ?? ''].map(x => esc(String(x))).join(','))].join('\r\n')
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'messages.csv'; a.click()
  }
  async function reprocessSelected() {
    setErr(null); setInfo(null)
    try {
      const r = await api<{ done: number; skipped: string[] }>('/api/messages/bulk-reprocess', { body: { ids: [...selected] } })
      setInfo(`${r.done} message(s) reprocessed.${r.skipped.length ? ' Skipped: ' + r.skipped.join('; ') : ''}`); setSelected(new Set()); list.reload()
    } catch (e) { setErr((e as Error).message) }
  }
  const changeTab = (k: string) => { setTab(k); setGrid(g => ({ ...g, page: 1 })); setSelected(new Set()) }

  return (
    <>
      <PageHead title="Messages">
        {channelId && <button onClick={() => { const p = new URLSearchParams(params); p.delete('channelId'); setParams(p) }}>Showing one channel · show all ×</button>}
        <button onClick={() => { list.reload(); counts.reload() }}><Icon name="refresh" size={15} /> Refresh</button>
        <button onClick={exportCsv} disabled={!list.data?.items.length}><Icon name="download" size={15} /> Export this page</button>
      </PageHead>
      <Tabs active={tab} onChange={changeTab} filtersOn={filters} onToggleFilters={() => setFilters(f => !f)}
        tabs={[{ key: 'all', label: 'All Messages', count: counts.data?.all ?? null }, { key: 'attention', label: 'Needs Attention', count: c.ERROR ?? 0 },
          { key: 'queued', label: 'Queued', count: (c.QUEUED ?? 0) + (c.RECEIVED ?? 0) }, { key: 'sent', label: 'Sent', count: c.SENT ?? 0 }, { key: 'filtered', label: 'Filtered', count: c.FILTERED ?? 0 }]} />
      {(selected.size > 0 || info || err) && (
        <div className="grid-toolbar">
          {selected.size > 0 && <><span className="sel-info">{selected.size} selected</span>{can('Editor') && <button className="primary" onClick={reprocessSelected}>Reprocess selected</button>}<button onClick={() => setSelected(new Set())}>Clear</button></>}
          {info && <span className="notice inline">{info}</span>}
          <ErrorText error={err} />
        </div>
      )}
      <ErrorText error={list.error} />
      <DataGrid columns={cols} rows={list.data?.items ?? []} rowKey={r => r.id} showFilters={filters} loading={list.loading}
        remote={{ total: list.data?.total ?? 0, state: grid, onState: setGrid }} selectable selected={selected} onSelect={setSelected}
        onRowClick={r => setOpen(r.id)} empty="No messages match." storageKey="messages" />
      {open && <MessageDetail id={open} onClose={() => setOpen(null)} onChange={list.reload} />}
    </>
  )
}

function MessageDetail({ id, onClose, onChange }: { id: string; onClose: () => void; onChange: () => void }) {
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
    try { await api(`/api/messages/${current}/destinations/${destId}/resend`, { method: 'POST' }); d.reload(); onChange() } catch (e) { setError((e as Error).message) }
  }
  async function reprocess() {
    setError(null)
    try { const r = await api<{ messageId: string }>(`/api/messages/${current}/reprocess`, { method: 'POST' }); onChange(); setCurrent(r.messageId); setExplained(null) } catch (e) { setError((e as Error).message) }
  }

  return (
    <Modal title="Message" onClose={onClose} wide>
      <ErrorText error={error ?? d.error} />
      {d.data && (
        <div className="stack">
          <div className="row between">
            <div><Badge status={d.data.message.status} /> <span className="small muted">{d.data.message.channelName} · {fmt(d.data.message.receivedAt)} · {d.data.message.id}</span></div>
            {can('Editor') && <button onClick={reprocess}>Reprocess from original</button>}
          </div>
          {d.data.message.originalMessageId && <div className="small"><a href="#" onClick={e => { e.preventDefault(); setCurrent(d.data!.message.originalMessageId!) }}>Reprocessed from an earlier message</a></div>}
          {(d.data.message.error || d.data.destinations.some(x => x.lastError)) && can('Editor') && <div><button onClick={explain}>Explain this error</button></div>}
          {explained && <div className="notice" style={{ whiteSpace: 'pre-wrap' }}>{explained}</div>}
          {d.data.message.error && <div className="error">{d.data.message.error}</div>}
          {d.data.validation && <details open><summary>What is wrong with the file</summary><pre className="log">{d.data.validation}</pre></details>}
          {d.data.ack && <details><summary>Acknowledgment prepared for the sender</summary><pre className="log">{d.data.ack}</pre></details>}
          <div className="grid2">
            <div><h4>Original</h4><pre className="log tall">{d.data.raw}</pre></div>
            <div><h4>After transformation</h4><pre className="log tall">{d.data.transformed ?? '(none)'}</pre></div>
          </div>
          <h4>Destinations</h4>
          <table>
            <thead><tr><th>Name</th><th>Status</th><th className="num">Attempts</th><th>Last error</th><th></th></tr></thead>
            <tbody>
              {d.data.destinations.map(x => (
                <tr key={x.id}><td>{x.destinationName}</td><td><Badge status={x.status} /></td><td className="num">{x.attempts}</td>
                  <td className="small bad-text">{x.lastError}</td>
                  <td>{can('Editor') && ['ERROR', 'SENT', 'RETRY'].includes(x.status) && <button onClick={() => resend(x.id)}>Send again</button>}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  )
}
