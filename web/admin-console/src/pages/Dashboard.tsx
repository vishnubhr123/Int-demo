import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { DataGrid, Tabs, type Col } from '../components/DataGrid'
import { Badge, ErrorText, PageHead, useAsync } from '../ui'

interface Row { id: string; name: string; state: string; error?: string; received: number; sent: number; queued: number; filtered: number; errors: number }
interface Dash {
  totals: { channels: number; deployed: number; received: number; sent: number; queued: number; errors: number }
  channels: Row[]
}

export function Dashboard() {
  const nav = useNavigate()
  const { data, error } = useAsync(() => api<Dash>('/api/dashboard?hours=24'), [], 5000)
  const [tab, setTab] = useState('all')
  const [filters, setFilters] = useState(true)
  if (error) return <div className="error">{error}</div>
  if (!data) return <p className="muted">Loading…</p>
  const t = data.totals
  const cards: [string, number, string, string][] = [
    ['Channels', t.channels, '', '/channels'], ['Running', t.deployed, 'ok', '/channels'], ['Received (24h)', t.received, '', '/messages'],
    ['Delivered', t.sent, 'ok', '/messages?status=SENT'], ['Waiting / retrying', t.queued, 'warn', '/messages?status=QUEUED'], ['Errors', t.errors, t.errors ? 'bad' : '', '/messages?status=ERROR'],
  ]
  const rows = data.channels.filter(c => tab === 'all' || (tab === 'attention' ? c.errors > 0 || c.state === 'FAILED' : c.state !== 'DEPLOYED'))
  const cols: Col<Row>[] = [
    { key: 'name', header: 'Channel', filter: 'text', sort: r => r.name, text: r => r.name, render: r => <Link className="idlink" to={`/channels/${r.id}`} onClick={e => e.stopPropagation()}>{r.name}</Link> },
    { key: 'state', header: 'State', filter: { options: ['DEPLOYED', 'UNDEPLOYED', 'FAILED'] }, sort: r => r.state, text: r => r.state, render: r => <><Badge status={r.state} />{r.error && <div className="small bad-text">{r.error}</div>}</> },
    { key: 'received', header: 'Received', align: 'right', sort: r => r.received, render: r => r.received },
    { key: 'sent', header: 'Delivered', align: 'right', sort: r => r.sent, render: r => r.sent },
    { key: 'queued', header: 'Waiting', align: 'right', sort: r => r.queued, render: r => r.queued },
    { key: 'filtered', header: 'Filtered', align: 'right', sort: r => r.filtered, render: r => r.filtered },
    { key: 'errors', header: 'Errors', align: 'right', sort: r => r.errors, render: r => (r.errors > 0 ? <Link className="bad-text" to={`/messages?channelId=${r.id}&status=ERROR`} onClick={e => e.stopPropagation()}>{r.errors}</Link> : 0) },
  ]
  return (
    <>
      <PageHead title="Dashboard" />
      <div className="cards">
        {cards.map(([label, n, cls, to]) => (
          <div key={label} className={`stat ${cls}`} style={{ cursor: 'pointer' }} onClick={() => nav(to)}><div className="n">{n}</div><div className="l">{label}</div></div>
        ))}
      </div>
      <ErrorText error={error} />
      <Tabs active={tab} onChange={setTab} filtersOn={filters} onToggleFilters={() => setFilters(f => !f)}
        tabs={[{ key: 'all', label: 'All channels (24 h)', count: data.channels.length },
          { key: 'attention', label: 'Needs attention', count: data.channels.filter(c => c.errors > 0 || c.state === 'FAILED').length },
          { key: 'stopped', label: 'Not running', count: data.channels.filter(c => c.state !== 'DEPLOYED').length }]} />
      <DataGrid columns={cols} rows={rows} rowKey={r => r.id} showFilters={filters} onRowClick={r => nav(`/channels/${r.id}`)}
        empty="No channels yet. Create one from the Channels page." storageKey="dashboard" />
    </>
  )
}
