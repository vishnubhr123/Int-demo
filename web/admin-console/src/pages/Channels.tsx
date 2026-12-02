import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api, type Channel } from '../api'
import { useAuth } from '../auth'
import { Icon } from '../components/Icon'
import { DataGrid, Tabs, type Col } from '../components/DataGrid'
import { Badge, ErrorText, PageHead, fmt, useAsync } from '../ui'

export function Channels() {
  const { can } = useAuth()
  const nav = useNavigate()
  const { data, error, reload, loading } = useAsync(() => api<Channel[]>('/api/channels'), [], 5000)
  const [actionError, setActionError] = useState<string | null>(null)
  const [tab, setTab] = useState('all')
  const [filters, setFilters] = useState(true)

  async function act(id: string, what: 'deploy' | 'undeploy') {
    setActionError(null)
    try { await api(`/api/channels/${id}/${what}`, { method: 'POST' }) } catch (e) { setActionError((e as Error).message) }
    reload()
  }
  const all = data ?? []
  const running = all.filter(c => c.state.state === 'DEPLOYED')
  const failed = all.filter(c => c.state.state === 'FAILED')
  const rows = tab === 'running' ? running : tab === 'stopped' ? all.filter(c => c.state.state === 'UNDEPLOYED') : tab === 'failed' ? failed : all

  const cols: Col<Channel>[] = [
    { key: 'name', header: 'Channel', width: 280, filter: 'text', sort: r => r.name, text: r => r.name, render: r => <><Link className="idlink" to={`/channels/${r.id}`} onClick={e => e.stopPropagation()}>{r.name}</Link>{r.description && <div className="small muted">{r.description}</div>}</> },
    { key: 'source', header: 'Source', filter: 'text', sort: r => r.sourceType, text: r => r.sourceType, render: r => r.sourceType },
    { key: 'dest', header: 'Destinations', align: 'right', sort: r => r.destinationCount, render: r => r.destinationCount },
    { key: 'state', header: 'Status', filter: { options: ['DEPLOYED', 'UNDEPLOYED', 'FAILED'] }, sort: r => r.state.state, text: r => r.state.state, render: r => <><Badge status={r.state.state} />{r.state.error && <div className="small bad-text">{r.state.error}</div>}</> },
    { key: 'received', header: 'Received', align: 'right', sort: r => r.state.received, render: r => r.state.received },
    { key: 'errors', header: 'Errors', align: 'right', sort: r => r.state.errors, render: r => r.state.errors },
    { key: 'updated', header: 'Updated', sort: r => r.updatedAt, render: r => <span className="small">{fmt(r.updatedAt)}</span> },
    { key: 'actions', header: '', width: 190, render: r => (
      <span className="row" onClick={e => e.stopPropagation()}>
        {can('Editor') && (r.state.state === 'DEPLOYED'
          ? <button onClick={() => act(r.id, 'undeploy')}><Icon name="stop" size={13} /> Stop</button>
          : <button className="primary" onClick={() => act(r.id, 'deploy')}><Icon name="play" size={13} /> Start</button>)}
        <Link className="btn" to={`/messages?channelId=${r.id}`}>Messages</Link>
      </span>) },
  ]
  return (
    <>
      <PageHead title="Channels">{can('Editor') && <Link className="btn primary" to="/channels/new"><Icon name="plus" size={16} /> New channel</Link>}</PageHead>
      <ErrorText error={error ?? actionError} />
      <Tabs active={tab} onChange={setTab} filtersOn={filters} onToggleFilters={() => setFilters(f => !f)}
        tabs={[{ key: 'all', label: 'All Channels', count: all.length }, { key: 'running', label: 'Running', count: running.length },
          { key: 'stopped', label: 'Stopped', count: all.length - running.length - failed.length }, { key: 'failed', label: 'Failed', count: failed.length }]} />
      <DataGrid columns={cols} rows={rows} rowKey={r => r.id} showFilters={filters} loading={loading} onRowClick={r => nav(`/channels/${r.id}`)}
        empty="No channels here yet." storageKey="channels" />
    </>
  )
}
