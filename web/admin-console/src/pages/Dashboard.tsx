import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { ColDef, ICellRendererParams } from 'ag-grid-community'
import { api } from '../api'
import { useAuth } from '../auth'
import { dateCol, linkCol, numCol, plainCol, tagCol } from '../components/grid/columns'
import { LpGrid } from '../components/grid/LpGrid'
import { Icon } from '../components/Icon'
import { Tabs } from '../components/Tabs'
import { Tag, TONE } from '../components/Tag'
import { toast } from '../components/Toast'
import { ErrorText, Modal, PageHead, fmt, useAsync } from '../ui'

interface Conn { name?: string; type: string; status: string }
interface Row {
  id: string; name: string; group: string; tags: string[]; enabled: boolean; state: string; error?: string
  revision: number; deployedRevision?: number | null; deployedAt?: string | null; lastReceivedAt?: string | null
  received: number; filtered: number; queued: number; sent: number; errored: number
  source: Conn; destinations: Conn[]
}
interface Dash { stats: string; channels: Row[] }

const STATE_LABEL: Record<string, string> = { DEPLOYED: 'Started', PAUSED: 'Paused', UNDEPLOYED: 'Stopped', FAILED: 'Failed' }
const STATE_COLOR: Record<string, string> = { Started: TONE.success, Paused: TONE.warning, Stopped: TONE.muted, Failed: TONE.danger }

function statusTone(s: string) {
  if (/^(Receiving|Sending|Polling)/.test(s)) return TONE.brand
  if (/Paused|Standby/.test(s)) return TONE.warning
  if (/Failed|Stopped/.test(s)) return TONE.muted
  return TONE.success
}

function SendMessage({ row, onClose }: { row: Row; onClose: () => void }) {
  const [text, setText] = useState('')
  const [res, setRes] = useState<{ messageId: string; status: string; error?: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const nav = useNavigate()
  async function send() {
    setError(null); setRes(null)
    try { setRes(await api(`/api/channels/${row.id}/send`, { body: { content: text } })) } catch (e) { setError((e as Error).message) }
  }
  return (
    <Modal title={`Send a message to ${row.name}`} onClose={onClose} wide>
      <div className="stack" data-testid="send-message">
        <p className="muted small">The message goes through the channel's filter, transformer and destinations as if the source had received it.</p>
        <textarea className="code" rows={12} value={text} onChange={e => setText(e.target.value)} placeholder="Paste an HL7, X12, XML, JSON or CSV message" spellCheck={false} />
        <div className="row">
          <input type="file" onChange={async e => { const f = e.target.files?.[0]; if (f) setText(await f.text()) }} />
          <button className="primary" disabled={!text} onClick={send}>Process message</button>
        </div>
        <ErrorText error={error} />
        {res && <div className={res.error ? 'error' : 'notice'}>Message {res.status.toLowerCase()}{res.error ? `: ${res.error}` : ''}. <button className="lp-link" onClick={() => nav(`/messages?channelId=${row.id}`)}>View messages</button></div>}
      </div>
    </Modal>
  )
}

interface LogLine { at: string; level: string; category: string; text: string }
interface ConnEvent { at: string; channelId: string; channel: string; connector: string; event: string; detail: string }
interface Maps { node: string; globalMap: { key: string; value: string }[]; globalChannelMap: { key: string; value: string }[] }

/** Bottom panel, as Mirth's Server Log, Connection Log and Global Maps tabs. */
function LogPanel() {
  const { can } = useAuth()
  const [tab, setTab] = useState('conn')
  const [open, setOpen] = useState(() => localStorage.getItem('nb.logpanel') !== '0')
  const conn = useAsync(() => (open && tab === 'conn' ? api<ConnEvent[]>('/api/logs/connections?limit=200') : Promise.resolve([])), [open, tab], 4000)
  const server = useAsync(() => (open && tab === 'server' ? api<LogLine[]>('/api/logs/server?limit=300') : Promise.resolve([])), [open, tab], 4000)
  const maps = useAsync(() => (open && tab === 'maps' ? api<Maps>('/api/global-maps') : Promise.resolve(null)), [open, tab], 5000)
  const tabs: [string, string][] = [['conn', 'Connection log'], ...(can('Super') ? [['server', 'Server log'] as [string, string]] : []), ...(can('Admin') ? [['maps', 'Global maps'] as [string, string]] : [])]
  return (
    <div className={`logpanel ${open ? 'open' : ''}`} data-testid="log-panel">
      <div className="logpanel-head">
        {tabs.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => { setTab(k); setOpen(true) }}>{l}</button>)}
        <span className="grow" />
        <button className="icon-btn" aria-label={open ? 'Hide log' : 'Show log'} onClick={() => setOpen(o => { localStorage.setItem('nb.logpanel', o ? '0' : '1'); return !o })}>{open ? '▾' : '▴'}</button>
      </div>
      {open && (
        <div className="logpanel-body">
          {tab === 'conn' && <table className="loglines"><tbody>{(conn.data ?? []).map((e, i) => (
            <tr key={i} className={/Error|Failed/.test(e.event) ? 'bad' : ''}><td>{fmt(e.at)}</td><td>{e.channel}</td><td>{e.connector}</td><td><strong>{e.event}</strong></td><td>{e.detail}</td></tr>))}
            {(conn.data ?? []).length === 0 && <tr><td className="muted">Nothing yet. Activity appears here as connectors read and send.</td></tr>}</tbody></table>}
          {tab === 'server' && <table className="loglines"><tbody>{(server.data ?? []).map((l, i) => (
            <tr key={i} className={l.level === 'ERROR' || l.level === 'CRITICAL' ? 'bad' : l.level === 'WARNING' ? 'warn' : ''}><td>{fmt(l.at)}</td><td>{l.level}</td><td>{l.category}</td><td>{l.text}</td></tr>))}</tbody></table>}
          {tab === 'maps' && maps.data && (
            <div className="grid2">
              <div><strong className="small">globalMap</strong><table className="loglines"><tbody>{maps.data.globalMap.map(m => <tr key={m.key}><td><code>{m.key}</code></td><td>{m.value}</td></tr>)}</tbody></table></div>
              <div><strong className="small">globalChannelMap</strong><table className="loglines"><tbody>{maps.data.globalChannelMap.map(m => <tr key={m.key}><td><code>{m.key}</code></td><td>{m.value}</td></tr>)}</tbody></table></div>
              <span className="small muted">Values on server {maps.data.node}. Each server keeps its own copy, as in Mirth.</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export function Dashboard() {
  const nav = useNavigate()
  const { can } = useAuth()
  const [stats, setStats] = useState<'current' | 'lifetime'>('current')
  const { data, error, loading, reload } = useAsync(() => api<Dash>(`/api/dashboard/channels?stats=${stats}`), [stats], 5000)
  const [group, setGroup] = useState('all')
  const [filters, setFilters] = useState(true)
  const [sendTo, setSendTo] = useState<Row | null>(null)
  const channels = data?.channels ?? []
  const groups = useMemo(() => [...new Set(channels.map(c => c.group).filter(Boolean))].sort(), [channels])
  const rows = useMemo(() => channels.filter(c => group === 'all' || (group === '' ? !c.group : c.group === group)), [channels, group])
  async function act(path: string, done: string, method = 'POST') {
    try { await api(path, { method, body: method === 'POST' ? {} : undefined }); toast.success(done); reload() } catch (e) { toast.error((e as Error).message) }
  }
  const cols = useMemo<ColDef<Row>[]>(() => [
    tagCol<Row>({ colId: 'state', headerName: 'Status', valueGetter: p => STATE_LABEL[p.data?.state ?? ''] ?? p.data?.state, options: Object.values(STATE_LABEL), colors: STATE_COLOR, width: 120 }),
    linkCol<Row>({ colId: 'name', headerName: 'Name', field: 'name', onOpen: r => nav(`/channels/${r.id}`), minWidth: 240,
      sub: r => r.error ? <span className="bad-text">{r.error}</span> : r.tags.length ? <span>{r.tags.map(t => <span key={t} className="mini-tag">{t}</span>)}</span> : r.group }),
    numCol<Row>({ colId: 'rev', headerName: 'Rev Δ', width: 90, filter: false, valueGetter: p => (p.data?.deployedRevision ? p.data.revision - p.data.deployedRevision : null),
      cellRenderer: (p: ICellRendererParams<Row>) => (p.value > 0 ? <span className="bad-text" title="Saved changes are not running yet. Restart the channel.">+{p.value}</span> : p.value === 0 ? '0' : '') }),
    dateCol<Row>({ colId: 'deployed', headerName: 'Deployed', headerTooltip: 'Last deployed', field: 'deployedAt', width: 175 }),
    numCol<Row>({ colId: 'received', headerName: 'Received', field: 'received' }),
    numCol<Row>({ colId: 'filtered', headerName: 'Filtered', field: 'filtered' }),
    numCol<Row>({ colId: 'queued', headerName: 'Queued', field: 'queued', cellStyle: p => (p.value > 0 ? { color: '#b54708', fontWeight: 700 } : undefined) }),
    numCol<Row>({ colId: 'sent', headerName: 'Sent', field: 'sent' }),
    numCol<Row>({ colId: 'errored', headerName: 'Errored', field: 'errored', cellStyle: p => (p.value > 0 ? { color: '#b42318', fontWeight: 700 } : undefined) }),
    plainCol<Row>({ colId: 'connection', headerName: 'Connection', minWidth: 150, flex: undefined, width: 150, valueGetter: p => p.data?.source.status,
      cellRenderer: (p: ICellRendererParams<Row>) => p.data ? <span title={p.data.destinations.map(d => `${d.name}: ${d.status}`).join('\n')}><Tag label={p.data.source.status} color={statusTone(p.data.source.status)} tooltip={p.data.source.status === 'Standby' ? 'Another server reads this source' : undefined} /></span> : null }),
    dateCol<Row>({ colId: 'last', headerName: 'Last message', field: 'lastReceivedAt', hide: true }),
  ], [nav])

  if (error) return <div className="error">{error}</div>
  if (!data) return <p className="muted">Loading…</p>
  const sum = (k: keyof Row) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0)
  const cards: [string, number, string, string][] = [
    ['Channels', rows.length, '', '/channels'], ['Started', rows.filter(r => r.state === 'DEPLOYED').length, 'ok', '/channels'],
    ['Received', sum('received'), '', '/messages'], ['Sent', sum('sent'), 'ok', '/messages?status=SENT'],
    ['Queued', sum('queued'), sum('queued') ? 'warn' : '', '/messages?status=QUEUED'], ['Errored', sum('errored'), sum('errored') ? 'bad' : '', '/messages?status=ERROR'],
  ]
  return (
    <div className="dash">
      <PageHead title="Dashboard">
        <div className="seg" role="group" aria-label="Statistics">
          <button className={stats === 'current' ? 'on' : ''} onClick={() => setStats('current')} title="Since statistics were last cleared">Current statistics</button>
          <button className={stats === 'lifetime' ? 'on' : ''} onClick={() => setStats('lifetime')} title="All messages still stored">Lifetime statistics</button>
        </div>
        {can('Admin') && <button onClick={() => { if (confirm('Clear the current statistics of every channel? Messages are kept.')) act('/api/channels/clear-stats', 'Statistics cleared.') }}>Clear all statistics</button>}
        {can('Admin') && <button onClick={() => { if (confirm('Restart every running channel?')) act('/api/channels/redeploy-all', 'Channels restarted.') }}><Icon name="refresh" size={16} /> Redeploy all</button>}
      </PageHead>
      <div className="cards">
        {cards.map(([label, n, cls, to]) => (
          <div key={label} className={`stat ${cls}`} style={{ cursor: 'pointer' }} role="link" tabIndex={0} onClick={() => nav(to)} onKeyDown={e => e.key === 'Enter' && nav(to)}>
            <div className="n">{n.toLocaleString()}</div><div className="l">{label}</div>
          </div>
        ))}
      </div>
      <Tabs active={group} onChange={setGroup} filtersOn={filters} onToggleFilters={() => setFilters(f => !f)}
        tabs={[{ key: 'all', label: 'All groups', count: channels.length }, ...groups.map(g => ({ key: g, label: g, count: channels.filter(c => c.group === g).length })),
          ...(groups.length ? [{ key: '', label: 'No group', count: channels.filter(c => !c.group).length }] : [])]} />
      <LpGrid<Row> columns={cols} rows={rows} rowId={r => r.id} loading={loading} showFilters={filters} storageKey="dashboard2" onRefresh={reload}
        onRowClick={r => nav(`/channels/${r.id}`)}
        rowActions={r => [
          { label: 'View messages', icon: 'messages', onClick: x => nav(`/messages?channelId=${x.id}`) },
          { label: 'Send message', icon: 'play', hidden: !can('Editor') || r.state === 'UNDEPLOYED' || r.state === 'FAILED', onClick: x => setSendTo(x) },
          { label: 'Pause source', icon: 'stop', hidden: !can('Editor') || r.state !== 'DEPLOYED', onClick: x => act(`/api/channels/${x.id}/pause`, 'Source paused. Queued deliveries continue.') },
          { label: 'Resume source', icon: 'play', hidden: !can('Editor') || r.state !== 'PAUSED', onClick: x => act(`/api/channels/${x.id}/resume`, 'Source resumed.') },
          { label: 'Start', icon: 'play', hidden: !can('Editor') || r.state === 'DEPLOYED' || r.state === 'PAUSED', onClick: x => act(`/api/channels/${x.id}/deploy`, 'Channel started.') },
          { label: 'Stop', icon: 'stop', hidden: !can('Editor') || (r.state !== 'DEPLOYED' && r.state !== 'PAUSED'), onClick: x => act(`/api/channels/${x.id}/undeploy`, 'Channel stopped.') },
          { label: 'Clear statistics', icon: 'refresh', hidden: !can('Editor'), onClick: x => act(`/api/channels/${x.id}/clear-stats`, 'Statistics cleared.') },
          { label: 'Remove all messages', icon: 'stop', danger: true, hidden: !can('Admin'), onClick: x => { if (confirm(`Delete every stored message of ${x.name}? This cannot be undone.`)) act(`/api/channels/${x.id}/messages`, 'Messages removed.', 'DELETE') } },
        ]}
        empty={{ title: 'No channels here', text: 'Create a channel on the Channels page.' }} />
      <LogPanel />
      {sendTo && <SendMessage row={sendTo} onClose={() => { setSendTo(null); reload() }} />}
    </div>
  )
}
