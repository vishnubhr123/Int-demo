import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, type MappingSummary } from '../api'
import { useAuth } from '../auth'
import { DataGrid, Tabs, type Col } from '../components/DataGrid'
import { Icon } from '../components/Icon'
import { Badge, ErrorText, PageHead, fmt, useAsync } from '../ui'

export function Mappings() {
  const { can } = useAuth()
  const nav = useNavigate()
  const { data, error, loading } = useAsync(() => api<MappingSummary[]>('/api/mappings'), [], 8000)
  const [tab, setTab] = useState('all')
  const [filters, setFilters] = useState(true)
  const all = data ?? []
  const count = (s: string) => all.filter(m => m.status === s).length
  const rows = tab === 'all' ? all : all.filter(m => m.status === tab)
  const cols: Col<MappingSummary>[] = [
    { key: 'name', header: 'Mapping', width: 300, filter: 'text', sort: r => r.name, text: r => r.name, render: r => <><Link className="idlink" to={`/mappings/${r.id}`} onClick={e => e.stopPropagation()}>{r.name}</Link><div className="small muted">{r.description}</div></> },
    { key: 'from', header: 'From', filter: { options: ['x12', 'csv', 'json', 'xml', 'hl7', 'xlsx'] }, sort: r => r.sourceFormat, text: r => r.sourceFormat, render: r => r.sourceFormat.toUpperCase() },
    { key: 'to', header: 'To', filter: { options: ['x12', 'csv', 'json', 'xml', 'hl7'] }, sort: r => r.targetFormat, text: r => r.targetFormat, render: r => r.targetFormat.toUpperCase() },
    { key: 'status', header: 'Status', filter: { options: ['DRAFT', 'IN_REVIEW', 'PUBLISHED'] }, sort: r => r.status, text: r => r.status, render: r => <><Badge status={r.status === 'IN_REVIEW' ? 'QUEUED' : r.status} />{r.hasUnpublishedChanges && r.publishedRevision != null && <div className="small muted">unpublished changes</div>}</> },
    { key: 'live', header: 'Live version', sort: r => r.publishedRevision ?? 0, render: r => (r.publishedRevision ? `v${r.publishedRevision}` : <span className="muted">not published</span>) },
    { key: 'updated', header: 'Last changed', sort: r => r.updatedAt, render: r => <span className="small">{fmt(r.updatedAt)}<div className="muted">{r.updatedBy}</div></span> },
  ]
  return (
    <>
      <PageHead title="Mapping Studio">{can('Editor') && <Link className="btn primary" to="/mappings/new"><Icon name="plus" size={16} /> New mapping</Link>}</PageHead>
      <ErrorText error={error} />
      <Tabs active={tab} onChange={setTab} filtersOn={filters} onToggleFilters={() => setFilters(f => !f)}
        tabs={[{ key: 'all', label: 'All Mappings', count: all.length }, { key: 'PUBLISHED', label: 'Published', count: count('PUBLISHED') },
          { key: 'IN_REVIEW', label: 'In Review', count: count('IN_REVIEW') }, { key: 'DRAFT', label: 'Drafts', count: count('DRAFT') }]} />
      <DataGrid columns={cols} rows={rows} rowKey={r => r.id} showFilters={filters} loading={loading} onRowClick={r => nav(`/mappings/${r.id}`)}
        empty="No mappings here yet. A mapping turns one format into another, for example CSV into an X12 invoice." storageKey="mappings" />
    </>
  )
}
