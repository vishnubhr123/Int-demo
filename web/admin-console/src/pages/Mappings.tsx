import { Link } from 'react-router-dom'
import { api, type MappingSummary } from '../api'
import { useAuth } from '../auth'
import { Badge, ErrorText, fmt, useAsync } from '../ui'

export function Mappings() {
  const { can } = useAuth()
  const { data, error } = useAsync(() => api<MappingSummary[]>('/api/mappings'), [], 8000)
  return (
    <>
      <div className="row between">
        <h2>Mapping Studio</h2>
        {can('Editor') && <Link className="btn primary" to="/mappings/new">New mapping</Link>}
      </div>
      <p className="muted">A mapping describes how data in one format becomes data in another: EDI, CSV, JSON, XML or HL7. Build it by connecting fields, test it with a sample, then publish it for channels to use.</p>
      <ErrorText error={error} />
      <table>
        <thead><tr><th>Name</th><th>From → To</th><th>Status</th><th>Live version</th><th>Last changed</th></tr></thead>
        <tbody>
          {data?.map(m => (
            <tr key={m.id}>
              <td><Link to={`/mappings/${m.id}`}>{m.name}</Link><div className="small muted">{m.description}</div></td>
              <td>{m.sourceFormat.toUpperCase()} → {m.targetFormat.toUpperCase()}</td>
              <td><Badge status={m.status === 'PUBLISHED' ? 'DEPLOYED' : m.status === 'IN_REVIEW' ? 'QUEUED' : 'DRAFT'} /> <span className="small">{m.status.replace('_', ' ')}</span>
                {m.hasUnpublishedChanges && m.publishedRevision != null && <div className="small muted">has unpublished changes</div>}</td>
              <td>{m.publishedRevision ? `v${m.publishedRevision}` : <span className="muted">not published</span>}</td>
              <td className="small">{fmt(m.updatedAt)}<div className="muted">{m.updatedBy}</div></td>
            </tr>
          ))}
          {data && data.length === 0 && <tr><td colSpan={5} className="muted">No mappings yet.</td></tr>}
        </tbody>
      </table>
    </>
  )
}
