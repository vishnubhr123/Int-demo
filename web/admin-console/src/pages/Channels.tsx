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
import { ErrorText, Field, Modal, PageHead, useAsync } from '../ui'

function Organize({ ch, groups, onClose, onDone }: { ch: Channel; groups: string[]; onClose: () => void; onDone: () => void }) {
  const [group, setGroup] = useState(ch.group ?? '')
  const [tags, setTags] = useState((ch.tags ?? []).join(', '))
  const [error, setError] = useState<string | null>(null)
  async function save() {
    setError(null)
    try { await api(`/api/channels/${ch.id}/organize`, { method: 'PUT', body: { group, tags: tags.split(',').map(t => t.trim()).filter(Boolean) } }); onDone() } catch (e) { setError((e as Error).message) }
  }
  return (
    <Modal title={`Group and tags for ${ch.name}`} onClose={onClose}>
      <div className="stack" data-testid="organize">
        <Field label="Group" help="Channels with the same group are shown together, as Mirth channel groups.">
          <input list="groups" value={group} onChange={e => setGroup(e.target.value)} placeholder="For example Hospital A, Vendors, ADT" />
          <datalist id="groups">{groups.map(g => <option key={g} value={g} />)}</datalist>
        </Field>
        <Field label="Tags" help="Comma separated, for example HL7, inbound, billing."><input value={tags} onChange={e => setTags(e.target.value)} /></Field>
        <ErrorText error={error} />
        <div className="row"><button className="primary" onClick={save}>Save</button><button onClick={onClose}>Cancel</button></div>
      </div>
    </Modal>
  )
}

export function Channels() {
  const { can } = useAuth()
  const nav = useNavigate()
  const { data, error, reload, loading } = useAsync(() => api<Channel[]>('/api/channels'), [], 5000)
  const [tab, setTab] = useState('all')
  const [filters, setFilters] = useState(true)
  const [organize, setOrganize] = useState<Channel | null>(null)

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
    textCol<Channel>({ colId: 'group', headerName: 'Group', field: 'group', maxWidth: 200 }),
    textCol<Channel>({ colId: 'tags', headerName: 'Tags', valueGetter: p => (p.data?.tags ?? []).join(', '), cellRenderer: (p: { data?: Channel }) => <span>{(p.data?.tags ?? []).map(t => <span key={t} className="mini-tag">{t}</span>)}</span> }),
    textCol<Channel>({ colId: 'source', headerName: 'Source', field: 'sourceType', maxWidth: 160 }),
    numCol<Channel>({ colId: 'dest', headerName: 'Destinations', field: 'destinationCount' }),
    tagCol<Channel>({ colId: 'state', headerName: 'Status', valueGetter: p => p.data?.state.state, options: ['DEPLOYED', 'UNDEPLOYED', 'FAILED'] }),
    numCol<Channel>({ colId: 'received', headerName: 'Received', valueGetter: p => p.data?.state.received }),
    numCol<Channel>({ colId: 'errors', headerName: 'Errors', valueGetter: p => p.data?.state.errors }),
    dateCol<Channel>({ colId: 'updated', headerName: 'Updated', field: 'updatedAt' }),
  ], [nav])

  return (
    <>
      <PageHead title="Channels">
        {can('Admin') && <button onClick={async () => { if (!confirm('Restart every running channel?')) return; try { const r = await api<{ restarted: number }>('/api/channels/redeploy-all', { body: {} }); toast.success(`${r.restarted} channel(s) restarted.`) } catch (e) { toast.error((e as Error).message) } }}><Icon name="refresh" size={16} /> Redeploy all</button>}
        {can('Editor') && <label className="btn" data-testid="import-channel"><Icon name="import" size={16} /> Import channel
          <input type="file" accept=".json,application/json" hidden onChange={async e => {
            const f = e.target.files?.[0]; e.target.value = ''
            if (!f) return
            try {
              const r = await api<{ id: string; name: string; passwordsToEnter: number }>('/api/channels/import', { body: JSON.parse(await f.text()) })
              toast.success(`Imported as "${r.name}" (stopped).${r.passwordsToEnter ? ` Enter ${r.passwordsToEnter} password(s) or key(s) again; they are not exported.` : ''}`)
              nav(`/channels/${r.id}`)
            } catch (x) { toast.error(x instanceof SyntaxError ? 'This is not a channel file.' : (x as Error).message) }
          }} /></label>}
        {can('Editor') && <Link className="btn primary" to="/channels/new"><Icon name="plus" size={16} /> New channel</Link>}
      </PageHead>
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
          { label: 'Group and tags', icon: 'filter', hidden: !can('Editor'), onClick: x => setOrganize(x) },
        ]}
        empty={{ title: 'No channels here yet', text: 'A channel receives data, changes it and delivers it.' }} />
      {organize && <Organize ch={organize} groups={[...new Set(all.map(c => c.group).filter((g): g is string => !!g))]} onClose={() => setOrganize(null)} onDone={() => { setOrganize(null); toast.success('Saved.'); reload() }} />}
    </>
  )
}
