import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, type Channel } from '../api'
import { ErrorText, PageHead, fmt, useAsync } from '../ui'

interface Row { id: string; channelId: string; messageId: string; destination: string; functionalId: string; sender: string; receiver: string; control: string; transactionCount: number; sentAt: string; ackStatus?: string | null; ackKind?: string | null; ackAt?: string | null; ackMessageId?: string | null; ackDetail: string }
interface Result { hours: number; counts: Record<string, number>; items: Row[] }

const FID: Record<string, string> = { IN: '810 invoice', PO: '850 order', PR: '855 order acknowledgment', SH: '856 ship notice', IB: '846 inventory', RA: '820 payment', HP: '835 claim payment', HC: '837 claim', BE: '834 enrollment', AG: '824 application advice', GF: '990 load response', SM: '204 load tender', QM: '214 shipment status' }
const STATUS: Record<string, [string, string]> = { A: ['Accepted', 'good'], E: ['Accepted with errors', 'warn'], P: ['Partly accepted', 'warn'], R: ['Rejected', 'bad'] }

/** 997 / 999 reconciliation: which X12 groups the partner has acknowledged, which are still waiting, and which are overdue. */
export function X12Acks() {
  const nav = useNavigate()
  const [state, setState] = useState('all')
  const [hours, setHours] = useState(24)
  const channels = useAsync(() => api<Channel[]>('/api/channels'), [])
  const r = useAsync(() => api<Result>(`/api/x12/acks?state=${state}&hours=${hours}&limit=500`), [state, hours], 30000)
  const names = Object.fromEntries((channels.data ?? []).map(c => [c.id, c.name]))
  const c = r.data?.counts ?? {}
  const overdueAt = Date.now() - hours * 3600e3
  const tile = (key: string, label: string, tone: string) => (
    <button type="button" className={`card x12-tile ${state === key ? 'on' : ''}`} onClick={() => setState(state === key ? 'all' : key)} data-testid={`ack-${key}`}>
      <span className={`x12-num ${tone}`}>{(c[key] ?? 0).toLocaleString()}</span><span className="small muted">{label}</span>
    </button>
  )
  return (
    <>
      <PageHead title="997 / 999 tracking"><button onClick={() => r.reload()}>Refresh</button></PageHead>
      <p className="muted small">Every X12 group a destination sends is recorded. When the partner's 997 or 999 arrives on any channel, it is matched by sender, receiver, group type and control number. A group still without an acknowledgment after the time below is overdue.</p>
      <div className="row x12-tiles">
        {tile('overdue', `Overdue (no 997 after ${hours} h)`, 'bad')}
        {tile('waiting', 'Waiting for 997', '')}
        {tile('rejected', 'Rejected or partly accepted', 'bad')}
        {tile('accepted', 'Accepted', 'good')}
        <label className="small">Overdue after <select value={hours} onChange={e => setHours(Number(e.target.value))} aria-label="Overdue after">{[1, 4, 8, 24, 48, 72].map(h => <option key={h} value={h}>{h} hours</option>)}</select></label>
      </div>
      <ErrorText error={r.error} />
      <div className="table-scroll" data-testid="x12-acks">
        <table className="dense">
          <thead><tr><th>Sent</th><th>Group</th><th>From → to</th><th>Control</th><th className="num">Sets</th><th>Channel / destination</th><th>Acknowledgment</th><th>Detail</th><th></th></tr></thead>
          <tbody>
            {(r.data?.items ?? []).map(x => {
              const st = x.ackStatus ? STATUS[x.ackStatus] ?? [x.ackStatus, ''] : new Date(x.sentAt).getTime() < overdueAt ? ['Overdue', 'bad'] : ['Waiting', 'warn']
              return (
                <tr key={x.id}>
                  <td className="small">{fmt(x.sentAt)}</td>
                  <td className="small"><b>{x.functionalId}</b> <span className="muted">{FID[x.functionalId] ?? ''}</span></td>
                  <td className="small">{x.sender} → {x.receiver}</td>
                  <td className="mono small">{x.control}</td>
                  <td className="num small">{x.transactionCount}</td>
                  <td className="small">{names[x.channelId] ?? x.channelId.slice(0, 8)} · {x.destination}</td>
                  <td><span className={`pill ${st[1]}`}>{st[0]}</span>{x.ackAt && <div className="small muted">{x.ackKind} · {fmt(x.ackAt)}</div>}</td>
                  <td className="small" style={{ maxWidth: 320 }}>{x.ackDetail}</td>
                  <td className="row">
                    <button className="sm" onClick={() => nav(`/message-browser?channelId=${x.channelId}&open=${x.messageId}`)}>Sent message</button>
                    {x.ackMessageId && <button className="sm" onClick={() => nav(`/message-browser?open=${x.ackMessageId}`)}>997</button>}
                  </td>
                </tr>
              )
            })}
            {r.data && r.data.items.length === 0 && <tr><td colSpan={9} className="mb-empty">Nothing here. X12 groups appear when a destination sends an X12 file (not a 997 or 999).</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  )
}
