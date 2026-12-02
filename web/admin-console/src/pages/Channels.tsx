import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import type { ColDef } from 'ag-grid-community'
import { api, type Channel } from '../api'
import { useAuth } from '../auth'
import { dateCol, linkCol, numCol, tagCol, textCol } from '../components/grid/columns'
import { LpGrid } from '../components/grid/LpGrid'
import { Icon } from '../components/Icon'
import { Tabs } from '../components/Tabs'
import { toast } from '../components/Toast'
import { ErrorText, PageHead, useAsync } from '../ui'

export function Channels() {
  const { can } = useAuth()
  const nav = useNavigate()
  const { data, error, reload, loading } = useAsync(() => api<Channel[]>('/api/channels'), [], 5000)
  const [tab, setTab] = useState('all')
  const [filters, setFilters] = useState(true)

  async function act(id: string, what: 'deploy' | 'undeploy') {
    try { await api(`/api/channels/${id}/${what}`, { method: 'POST' }); toast.success(what === 'deploy' ? 'Channel started.' : 'Channel stopped.') } catch (e) { toast.error((e as Error).message, 'Could not change the channel') }
    reload()
  }
  const all = data ?? []
  const running = all.filter(c => c.state.state === 'DEPLOYED')
  const failed = all.filter(c => c.state.state === 'FAILED')
  const rows = tab === 'running' ? running : tab === 'stopped' ? all.filter(c => c.state.state === 'UNDEPLOYED') : tab === 'failed' ? failed : all

  const cols = useMemo<ColDef<Channel>[]>(() => [
    linkCol<Channel>({ colId: 'name', headerName: 'Channel', field: 'name', onOpen: r => nav(`/channels/${r.id}`), sub: r => r.description, minWidth: 280 }),
    textCol<Channel>({ colId: 'source', headerName: 'Source', field: 'sourceType', maxWidth: 160 }),
    numCol<Channel>({ colId: 'dest', headerName: 'Destinations', field: 'destinationCount' }),
    tagCol<Channel>({ colId: 'state', headerName: 'Status', valueGetter: p => p.data?.state.state, options: ['DEPLOYED', 'UNDEPLOYED', 'FAILED'] }),
    numCol<Channel>({ colId: 'received', headerName: 'Received', valueGetter: p => p.data?.state.received }),
    numCol<Channel>({ colId: 'errors', headerName: 'Errors', valueGetter: p => p.data?.state.errors }),
    dateCol<Channel>({ colId: 'updated', headerName: 'Updated', field: 'updatedAt' }),
  ], [nav])

  return (
    <>
      <PageHead title="Channels">{can('Editor') && <Link className="btn primary" to="/channels/new"><Icon name="plus" size={16} /> New channel</Link>}</PageHead>
      <ErrorText error={error} />
      <Tabs active={tab} onChange={setTab} filtersOn={filters} onToggleFilters={() => setFilters(f => !f)}
        tabs={[{ key: 'all', label: 'All Channels', count: all.length }, { key: 'running', label: 'Running', count: running.length },
          { key: 'stopped', label: 'Stopped', count: all.length - running.length - failed.length }, { key: 'failed', label: 'Failed', count: failed.length }]} />
      <LpGrid<Channel> columns={cols} rows={rows} rowId={r => r.id} loading={loading} showFilters={filters} storageKey="channels"
        onRowClick={r => nav(`/channels/${r.id}`)}
        rowActions={r => [
          { label: 'Open', icon: 'channels', onClick: x => nav(`/channels/${x.id}`) },
          { label: 'Stop', icon: 'stop', hidden: !can('Editor') || r.state.state !== 'DEPLOYED', onClick: x => act(x.id, 'undeploy') },
          { label: 'Start', icon: 'play', hidden: !can('Editor') || r.state.state === 'DEPLOYED', onClick: x => act(x.id, 'deploy') },
          { label: 'View messages', icon: 'messages', onClick: x => nav(`/messages?channelId=${x.id}`) },
        ]}
        empty={{ title: 'No channels here yet', text: 'A channel receives data, changes it and delivers it.' }} />
    </>
  )
}
