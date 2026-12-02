import { Link } from 'react-router-dom'
import { api } from '../api'
import { Badge, useAsync } from '../ui'

interface Dash {
  totals: { channels: number; deployed: number; received: number; sent: number; queued: number; errors: number }
  channels: { id: string; name: string; state: string; error?: string; received: number; sent: number; queued: number; filtered: number; errors: number }[]
}

export function Dashboard() {
  const { data, error } = useAsync(() => api<Dash>('/api/dashboard?hours=24'), [], 5000)
  if (error) return <div className="error">{error}</div>
  if (!data) return <p className="muted">Loading…</p>
  const t = data.totals
  const cards: [string, number, string][] = [
    ['Channels', t.channels, ''], ['Running', t.deployed, 'ok'], ['Received (24h)', t.received, ''],
    ['Delivered', t.sent, 'ok'], ['Waiting / retrying', t.queued, 'warn'], ['Errors', t.errors, t.errors ? 'bad' : ''],
  ]
  return (
    <>
      <h2>Dashboard</h2>
      <div className="cards">
        {cards.map(([label, n, cls]) => (
          <div key={label} className={`stat ${cls}`}><div className="n">{n}</div><div className="l">{label}</div></div>
        ))}
      </div>
      <h3>Channels (last 24 hours)</h3>
      <table>
        <thead><tr><th>Channel</th><th>State</th><th className="num">Received</th><th className="num">Delivered</th><th className="num">Waiting</th><th className="num">Filtered</th><th className="num">Errors</th></tr></thead>
        <tbody>
          {data.channels.map(c => (
            <tr key={c.id}>
              <td><Link to={`/channels/${c.id}`}>{c.name}</Link></td>
              <td><Badge status={c.state} />{c.error && <div className="small bad-text">{c.error}</div>}</td>
              <td className="num">{c.received}</td><td className="num">{c.sent}</td><td className="num">{c.queued}</td>
              <td className="num">{c.filtered}</td>
              <td className="num">{c.errors > 0 ? <Link className="bad-text" to={`/messages?channelId=${c.id}&status=ERROR`}>{c.errors}</Link> : 0}</td>
            </tr>
          ))}
          {data.channels.length === 0 && <tr><td colSpan={7} className="muted">No channels yet. <Link to="/channels/new">Create your first channel.</Link></td></tr>}
        </tbody>
      </table>
    </>
  )
}
