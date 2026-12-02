import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, type Channel } from '../api'
import { useAuth } from '../auth'
import { Badge, ErrorText, fmt, useAsync } from '../ui'

export function Channels() {
  const { can } = useAuth()
  const { data, error, reload } = useAsync(() => api<Channel[]>('/api/channels'), [], 5000)
  const [actionError, setActionError] = useState<string | null>(null)

  async function act(id: string, what: 'deploy' | 'undeploy') {
    setActionError(null)
    try { await api(`/api/channels/${id}/${what}`, { method: 'POST' }) } catch (e) { setActionError((e as Error).message) }
    reload()
  }

  return (
    <>
      <div className="row between">
        <h2>Channels</h2>
        {can('Editor') && <Link className="btn primary" to="/channels/new">New channel</Link>}
      </div>
      <ErrorText error={error ?? actionError} />
      <table>
        <thead><tr><th>Name</th><th>From</th><th>To</th><th>State</th><th className="num">Received</th><th>Updated</th><th></th></tr></thead>
        <tbody>
          {(data ?? []).map(c => (
            <tr key={c.id}>
              <td><Link to={`/channels/${c.id}`}>{c.name}</Link><div className="small muted">{c.description}</div></td>
              <td>{c.sourceType}</td>
              <td>{c.destinationCount} destination(s)</td>
              <td><Badge status={c.state.state} />{c.state.error && <div className="small bad-text">{c.state.error}</div>}</td>
              <td className="num">{c.state.received}</td>
              <td className="small">{fmt(c.updatedAt)}</td>
              <td className="actions">
                {can('Editor') && (c.state.state === 'DEPLOYED'
                  ? <button onClick={() => act(c.id, 'undeploy')}>Stop</button>
                  : <button className="primary" onClick={() => act(c.id, 'deploy')}>Start</button>)}
                <Link className="btn" to={`/messages?channelId=${c.id}`}>Messages</Link>
              </td>
            </tr>
          ))}
          {data && data.length === 0 && <tr><td colSpan={7} className="muted">No channels yet.</td></tr>}
        </tbody>
      </table>
    </>
  )
}
