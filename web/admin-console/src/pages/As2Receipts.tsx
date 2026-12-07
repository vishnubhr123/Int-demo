import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, type Channel } from '../api'
import { ErrorText, PageHead, fmt, useAsync } from '../ui'

interface Receipt { id: string; channelId: string; direction: 'in' | 'out'; messageId?: string | null; as2MessageId: string; partner: string; mic?: string | null; micAlg: string; status: string; detail: string; createdAt: string; updatedAt: string }

const TONE: Record<string, string> = { ok: 'good', accepted: 'good', failed: 'bad', refused: 'bad', waiting: 'warn', sent: '' }
const LABEL: Record<string, string> = { ok: 'Receipt OK', accepted: 'Accepted', failed: 'Receipt failed', refused: 'Refused', waiting: 'Waiting for receipt', sent: 'Sent, no receipt' }

/** AS2 messages and their receipts (MDN): what we sent and the partner confirmed, and what partners sent us. */
export function As2Receipts() {
  const nav = useNavigate()
  const channels = useAsync(() => api<Channel[]>('/api/channels'), [])
  const [channelId, setChannelId] = useState('')
  const [dir, setDir] = useState('')
  const [status, setStatus] = useState('')
  const list = useAsync(() => api<Receipt[]>(`/api/as2/receipts?limit=500${channelId ? `&channelId=${channelId}` : ''}`), [channelId], 15000)
  const names = Object.fromEntries((channels.data ?? []).map(c => [c.id, c.name]))
  const as2Channels = (channels.data ?? []).filter(c => c.sourceType === 'as2' || (c.config?.destinations ?? []).some(d => d.type === 'as2') || (list.data ?? []).some(r => r.channelId === c.id))
  const rows = (list.data ?? []).filter(r => (!dir || r.direction === dir) && (!status || r.status === status))
  const count = (s: string) => (list.data ?? []).filter(r => r.status === s).length

  return (
    <>
      <PageHead title="AS2 receipts">
        <button onClick={() => list.reload()}>Refresh</button>
      </PageHead>
      <p className="muted small">Every AS2 message with its receipt (MDN). <b>Sent</b>: we sent it and the partner's receipt was checked (signature and MIC). <b>Received</b>: a partner sent it and we answered with a receipt. Receipts that are still waiting or failed need a look.</p>
      <div className="row" style={{ margin: '8px 0' }}>
        <select value={channelId} onChange={e => setChannelId(e.target.value)} aria-label="Channel">
          <option value="">All channels</option>
          {as2Channels.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select value={dir} onChange={e => setDir(e.target.value)} aria-label="Direction">
          <option value="">Sent and received</option><option value="out">Sent by us</option><option value="in">Received from partners</option>
        </select>
        <select value={status} onChange={e => setStatus(e.target.value)} aria-label="Status">
          <option value="">Any status</option>
          {Object.entries(LABEL).map(([k, l]) => <option key={k} value={k}>{l} ({count(k)})</option>)}
        </select>
        {(count('failed') + count('refused') + count('waiting')) > 0 && <span className="pill warn">{count('failed') + count('refused')} failed · {count('waiting')} waiting</span>}
      </div>
      <ErrorText error={list.error} />
      <div className="table-scroll" data-testid="as2-receipts">
        <table className="dense">
          <thead><tr><th>When</th><th>Direction</th><th>Partner</th><th>Channel</th><th>Status</th><th>Detail</th><th>AS2 message id</th><th>MIC</th><th></th></tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.id}>
                <td className="small">{fmt(r.updatedAt)}</td>
                <td className="small">{r.direction === 'out' ? 'Sent' : 'Received'}</td>
                <td className="small">{r.partner}</td>
                <td className="small">{names[r.channelId] ?? r.channelId.slice(0, 8)}</td>
                <td><span className={`pill ${TONE[r.status] ?? ''}`}>{LABEL[r.status] ?? r.status}</span></td>
                <td className="small" style={{ maxWidth: 360 }}>{r.detail}</td>
                <td className="mono small" style={{ maxWidth: 260, overflowWrap: 'anywhere' }}>{r.as2MessageId}</td>
                <td className="mono small" title={r.micAlg}>{r.mic ? r.mic.slice(0, 12) + '…' : ''}</td>
                <td>{r.messageId && <button className="sm" onClick={() => nav(`/message-browser?channelId=${r.channelId}&open=${r.messageId}`)}>Message</button>}</td>
              </tr>
            ))}
            {list.data && rows.length === 0 && <tr><td colSpan={9} className="mb-empty">No AS2 messages yet. Set up an AS2 Listener source or an AS2 Sender destination on a channel.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  )
}
