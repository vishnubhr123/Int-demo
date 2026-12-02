import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { ColDef } from 'ag-grid-community'
import { api, type MappingSummary } from '../api'
import { useAuth } from '../auth'
import { dateCol, linkCol, numCol, selectCol, tagCol } from '../components/grid/columns'
import { LpGrid } from '../components/grid/LpGrid'
import { Icon } from '../components/Icon'
import { Tabs } from '../components/Tabs'
import { ErrorText, PageHead, useAsync } from '../ui'

export function Mappings() {
  const { can } = useAuth()
  const nav = useNavigate()
  const { data, error, loading } = useAsync(() => api<MappingSummary[]>('/api/mappings'), [], 8000)
  const [tab, setTab] = useState('all')
  const [filters, setFilters] = useState(true)
  const all = useMemo(() => [...(data ?? [])].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))), [data])
  const count = (s: string) => all.filter(m => m.status === s).length
  const rows = tab === 'all' ? all : all.filter(m => m.status === tab)
  const formats = ['x12', 'csv', 'json', 'xml', 'hl7', 'xlsx']
  const cols = useMemo<ColDef<MappingSummary>[]>(() => [
    linkCol<MappingSummary>({ colId: 'name', headerName: 'Mapping', field: 'name', onOpen: r => nav(`/mappings/${r.id}`), sub: r => r.description, minWidth: 280 }),
    selectCol<MappingSummary>({ colId: 'from', headerName: 'From', field: 'sourceFormat', options: formats, valueFormatter: p => String(p.value ?? '').toUpperCase(), maxWidth: 140 }),
    selectCol<MappingSummary>({ colId: 'to', headerName: 'To', field: 'targetFormat', options: formats.filter(f => f !== 'xlsx'), valueFormatter: p => String(p.value ?? '').toUpperCase(), maxWidth: 140 }),
    tagCol<MappingSummary>({ colId: 'status', headerName: 'Status', field: 'status', options: ['DRAFT', 'IN_REVIEW', 'PUBLISHED'] }),
    numCol<MappingSummary>({ colId: 'live', headerName: 'Live version', field: 'publishedRevision', valueFormatter: p => (p.value ? `v${p.value}` : 'not published') }),
    dateCol<MappingSummary>({ colId: 'updated', headerName: 'Last changed', field: 'updatedAt' }),
  ], [nav])
  return (
    <>
      <PageHead title="Mapping Studio">{can('Editor') && <Link className="btn primary" to="/mappings/new"><Icon name="plus" size={16} /> New mapping</Link>}</PageHead>
      <ErrorText error={error} />
      <Tabs active={tab} onChange={setTab} filtersOn={filters} onToggleFilters={() => setFilters(f => !f)}
        tabs={[{ key: 'all', label: 'All Mappings', count: all.length }, { key: 'PUBLISHED', label: 'Published', count: count('PUBLISHED') },
          { key: 'IN_REVIEW', label: 'In Review', count: count('IN_REVIEW') }, { key: 'DRAFT', label: 'Drafts', count: count('DRAFT') }]} />
      <LpGrid<MappingSummary> columns={cols} rows={rows} rowId={r => r.id} loading={loading} showFilters={filters} storageKey="mappings"
        onRowClick={r => nav(`/mappings/${r.id}`)}
        empty={{ title: 'No mappings here yet', text: 'A mapping turns one format into another, for example CSV into an X12 invoice.' }} />
    </>
  )
}
