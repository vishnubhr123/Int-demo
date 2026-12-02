import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { linkCol, numCol, tagCol } from '../components/grid/columns'
import { LpGrid } from '../components/grid/LpGrid'
import { Tabs } from '../components/Tabs'
import { ErrorText, PageHead, useAsync } from '../ui'
import type { ColDef } from 'ag-grid-community'

interface Row { id: string; name: string; state: string; error?: string; received: number; sent: number; queued: number; filtered: number; errors: number }
interface Dash {
  totals: { channels: number; deployed: number; received: number; sent: number; queued: number; errors: number }
  channels: Row[]
}

export function Dashboard() {
  const nav = useNavigate()
  const { data, error, loading } = useAsync(() => api<Dash>('/api/dashboard?hours=24'), [], 5000)
  const [tab, setTab] = useState('all')
  const [filters, setFilters] = useState(true)
  const channels = data?.channels ?? []
  const rows = useMemo(() => channels.filter(c => tab === 'all' || (tab === 'attention' ? c.errors > 0 || c.state === 'FAILED' : c.state !== 'DEPLOYED')), [channels, tab])
  const cols = useMemo<ColDef<Row>[]>(() => [
    linkCol<Row>({ colId: 'name', headerName: 'Channel', field: 'name', onOpen: r => nav(`/channels/${r.id}`), sub: r => r.error && <span className="bad-text">{r.error}</span> }),
    tagCol<Row>({ colId: 'state', headerName: 'State', field: 'state', options: ['DEPLOYED', 'UNDEPLOYED', 'FAILED'] }),
    numCol<Row>({ colId: 'received', headerName: 'Received', field: 'received' }),
    numCol<Row>({ colId: 'sent', headerName: 'Delivered', field: 'sent' }),
    numCol<Row>({ colId: 'queued', headerName: 'Waiting', field: 'queued' }),
    numCol<Row>({ colId: 'filtered', headerName: 'Filtered', field: 'filtered' }),
    numCol<Row>({ colId: 'errors', headerName: 'Errors', field: 'errors', cellStyle: p => (p.value > 0 ? { color: '#b42318', fontWeight: 700 } : undefined) }),
  ], [nav])

  if (error) return <div className="error">{error}</div>
  if (!data) return <p className="muted">Loading…</p>
  const t = data.totals
  const cards: [string, number, string, string][] = [
    ['Channels', t.channels, '', '/channels'], ['Running', t.deployed, 'ok', '/channels'], ['Received (24h)', t.received, '', '/messages'],
    ['Delivered', t.sent, 'ok', '/messages?status=SENT'], ['Waiting / retrying', t.queued, 'warn', '/messages?status=QUEUED'], ['Errors', t.errors, t.errors ? 'bad' : '', '/messages?status=ERROR'],
  ]
  return (
    <>
      <PageHead title="Dashboard" />
      <div className="cards">
        {cards.map(([label, n, cls, to]) => (
          <div key={label} className={`stat ${cls}`} style={{ cursor: 'pointer' }} role="link" tabIndex={0} onClick={() => nav(to)} onKeyDown={e => e.key === 'Enter' && nav(to)}>
            <div className="n">{n}</div><div className="l">{label}</div>
          </div>
        ))}
      </div>
      <ErrorText error={error} />
      <Tabs active={tab} onChange={setTab} filtersOn={filters} onToggleFilters={() => setFilters(f => !f)}
        tabs={[{ key: 'all', label: 'All channels (24 h)', count: channels.length },
          { key: 'attention', label: 'Needs attention', count: channels.filter(c => c.errors > 0 || c.state === 'FAILED').length },
          { key: 'stopped', label: 'Not running', count: channels.filter(c => c.state !== 'DEPLOYED').length }]} />
      <LpGrid<Row> columns={cols} rows={rows} rowId={r => r.id} loading={loading} showFilters={filters} storageKey="dashboard"
        onRowClick={r => nav(`/channels/${r.id}`)} empty={{ title: 'No channels here', text: 'Create a channel on the Channels page.' }} />
    </>
  )
}
