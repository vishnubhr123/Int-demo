import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, type Channel } from '../api'
import { useAuth } from '../auth'
import { Badge, ErrorText, Modal, fmt, useAsync } from '../ui'

interface Msg { id: string; channelId: string; channelName: string; receivedAt: string; status: string; correlationId?: string; error?: string; originalMessageId?: string }
interface Detail {
  message: Msg
  raw?: string
  transformed?: string
  ack?: string
  validation?: string
  destinations: { id: string; destinationName: string; status: string; attempts: number; lastError?: string; sentAt?: string; payload: string }[]
}

const STATUSES = ['', 'RECEIVED', 'QUEUED', 'SENT', 'FILTERED', 'ERROR', 'PROCESSED']
const PAGE = 25

export function Messages() {
  const [params, setParams] = useSearchParams()
  const channelId = params.get('channelId') ?? ''
  const status = params.get('status') ?? ''
  const [q, setQ] = useState(params.get('q') ?? '')
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<string | null>(null)
  const channels = useAsync(() => api<Channel[]>('/api/channels'), [])
  const qs = new URLSearchParams({ limit: String(PAGE), offset: String(page * PAGE) })
  if (channelId) qs.set('channelId', channelId)
  if (status) qs.set('status', status)
  if (params.get('q')) qs.set('q', params.get('q')!)
  const list = useAsync(() => api<{ total: number; items: Msg[] }>(`/api/messages?${qs}`), [channelId, status, params.get('q'), page], 5000)

  const setParam = (k: string, v: string) => { const p = new URLSearchParams(params); v ? p.set(k, v) : p.delete(k); setParams(p); setPage(0) }

  return (
    <>
      <h2>Messages</h2>
      <form className="row filters" onSubmit={e => { e.preventDefault(); setParam('q', q) }}>
        <select value={channelId} onChange={e => setParam('channelId', e.target.value)} aria-label="Channel">
          <option value="">All channels</option>
          {channels.data?.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select value={status} onChange={e => setParam('status', e.target.value)} aria-label="Status">
          {STATUSES.map(s => <option key={s} value={s}>{s || 'Any status'}</option>)}
        </select>
        <input placeholder="Search content, id or reference" value={q} onChange={e => setQ(e.target.value)} />
        <button>Search</button>
      </form>
      <ErrorText error={list.error} />
      <table>
        <thead><tr><th>Received</th><th>Channel</th><th>Status</th><th>Reference</th><th>Error</th></tr></thead>
        <tbody>
          {list.data?.items.map(m => (
            <tr key={m.id} className="click" onClick={() => setOpen(m.id)}>
              <td className="small">{fmt(m.receivedAt)}</td><td>{m.channelName}</td><td><Badge status={m.status} /></td>
              <td className="small">{m.correlationId ?? m.id.slice(0, 8)}</td><td className="small bad-text">{m.error}</td>
            </tr>
          ))}
          {list.data && list.data.items.length === 0 && <tr><td colSpan={5} className="muted">No messages match.</td></tr>}
        </tbody>
      </table>
      {list.data && (
        <div className="row between">
          <span className="small muted">{list.data.total} message(s)</span>
          <div className="row">
            <button disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
            <button disabled={(page + 1) * PAGE >= list.data.total} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        </div>
      )}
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
    try { const r = await api<{ messageId: string }>(`/api/messages/${current}/reprocess`, { method: 'POST' }); onChange(); setCurrent(r.messageId) } catch (e) { setError((e as Error).message) }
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
