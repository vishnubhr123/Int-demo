import { ImportFiles } from '../components/ImportFiles'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import type { ColDef } from 'ag-grid-community'
import { api, type Channel } from '../api'
import { useAuth } from '../auth'
import { dateCol, linkCol, plainCol, tagCol, textCol } from '../components/grid/columns'
import { LpGrid } from '../components/grid/LpGrid'
import { Icon } from '../components/Icon'
import { Tabs } from '../components/Tabs'
import { toast } from '../components/Toast'
import { Badge, ErrorText, Field, Modal, PageHead, fmt, useAsync } from '../ui'

// ====================== schedules ======================
interface Schedule { id: string; name: string; channelId: string; channelName: string; cron: string; timezone: string; enabled: boolean; catchUp?: boolean; lastRunAt?: string; lastStatus?: string; nextRunAt?: string | null }
interface ScheduleRun { id: string; dueAt: string; startedAt: string; node: string; kind: string; result: string; lateMs: number }

const CRON_HINTS: [string, string][] = [
  ['Every 15 minutes', '*/15 * * * *'], ['Every hour', '0 * * * *'], ['Every day at 06:00', '0 6 * * *'],
  ['Weekdays at 06:00', '0 6 * * 1-5'], ['Every Monday at 08:30', '30 8 * * 1'], ['First day of the month', '0 3 1 * *'],
]

export function Schedules() {
  const { can } = useAuth()
  const { data, error, reload, loading } = useAsync(() => api<Schedule[]>('/api/schedules'), [], 10000)
  const [editing, setEditing] = useState<Partial<Schedule> | null>(null)
  const [filters, setFilters] = useState(true)
  const [history, setHistory] = useState<Schedule | null>(null)
  async function runNow(s: Schedule) {
    try { await api(`/api/schedules/${s.id}/run`, { method: 'POST' }); toast.success(`${s.channelName} is checking for data now.`); reload() } catch (e) { toast.error((e as Error).message) }
  }
  const cols = useMemo<ColDef<Schedule>[]>(() => [
    linkCol<Schedule>({ colId: 'name', headerName: 'Name', field: 'name', onOpen: r => can('Editor') && setEditing(r) }),
    textCol<Schedule>({ colId: 'channel', headerName: 'Channel', field: 'channelName' }),
    plainCol<Schedule>({ colId: 'when', headerName: 'When', valueGetter: p => (p.data ? `${p.data.cron}  ${p.data.timezone}` : '') }),
    tagCol<Schedule>({ colId: 'status', headerName: 'Status', valueGetter: p => (p.data?.enabled ? 'ACTIVE' : 'DISABLED'), options: ['ACTIVE', 'DISABLED'] }),
    dateCol<Schedule>({ colId: 'next', headerName: 'Next run', field: 'nextRunAt' }),
    dateCol<Schedule>({ colId: 'last', headerName: 'Last run', field: 'lastRunAt' }),
    plainCol<Schedule>({ colId: 'result', headerName: 'Result', field: 'lastStatus' }),
  ], [can])
  return (
    <>
      <PageHead title="Schedules">{can('Editor') && <button className="primary" onClick={() => setEditing({ cron: '0 6 * * 1-5', timezone: 'UTC', enabled: true })}><Icon name="plus" size={16} /> New schedule</button>}</PageHead>
      <ErrorText error={error} />
      <Tabs active="all" onChange={() => {}} filtersOn={filters} onToggleFilters={() => setFilters(f => !f)} tabs={[{ key: 'all', label: 'All Schedules', count: data?.length ?? null }]}
        right={<span className="small muted" style={{ padding: '0 8px' }}>A schedule tells a channel to look for new data at set times. Set the channel source to check only on request (Check every = 0).</span>} />
      <LpGrid<Schedule> columns={cols} rows={data ?? []} rowId={r => r.id} loading={loading} showFilters={filters} storageKey="schedules"
        onRowClick={r => can('Editor') && setEditing(r)}
        rowActions={can('Editor') ? (() => [
          { label: 'Run now', icon: 'play', onClick: x => runNow(x) },
          { label: 'Run history', icon: 'audit', onClick: x => setHistory(x) },
          { label: 'Edit', icon: 'schedule', onClick: x => setEditing(x) },
          { label: 'Delete', danger: true, onClick: async x => { if (confirm('Delete this schedule?')) { await api(`/api/schedules/${x.id}`, { method: 'DELETE' }); toast.success('Schedule deleted.'); reload() } } },
        ]) : undefined}
        empty={{ title: 'No schedules yet', text: 'Use a schedule to fetch partner files at fixed times.' }} />
      {history && <RunHistory s={history} onClose={() => setHistory(null)} />}
      {editing && <ScheduleForm initial={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); toast.success('Schedule saved.'); reload() }} />}
    </>
  )
}
/** Every run of a schedule: when it was due, how late it started, on which server, and what happened. */
function RunHistory({ s, onClose }: { s: Schedule; onClose: () => void }) {
  const runs = useAsync(() => api<ScheduleRun[]>(`/api/schedules/${s.id}/runs?limit=200`), [s.id], 10000)
  const late = (ms: number) => (ms < 1000 ? 'on time' : ms < 60000 ? `${Math.round(ms / 1000)} s late` : `${Math.round(ms / 60000)} min late`)
  return (
    <Modal title={`Runs of ${s.name}`} onClose={onClose} wide>
      <p className="small muted">{s.channelName} · {s.cron} ({s.timezone}). {s.nextRunAt ? `Next run ${fmt(s.nextRunAt)}.` : ''}</p>
      <ErrorText error={runs.error} />
      <div className="table-scroll" style={{ maxHeight: 480 }} data-testid="schedule-runs">
        <table className="dense">
          <thead><tr><th>Due</th><th>Started</th><th>Timing</th><th>How</th><th>Server</th><th>Result</th></tr></thead>
          <tbody>
            {(runs.data ?? []).map(r => (
              <tr key={r.id}>
                <td className="small">{fmt(r.dueAt)}</td><td className="small">{fmt(r.startedAt)}</td>
                <td className="small">{r.kind === 'manual' ? '' : late(r.lateMs)}</td>
                <td className="small">{r.kind === 'manual' ? 'Run now' : r.kind === 'missed' ? 'Catch-up' : 'Scheduled'}</td>
                <td className="small muted">{r.node}</td>
                <td className={`small ${r.result.startsWith('Skipped') ? 'bad-text' : ''}`}>{r.result}</td>
              </tr>
            ))}
            {runs.data && runs.data.length === 0 && <tr><td colSpan={6} className="mb-empty">No runs yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </Modal>
  )
}
function ScheduleForm({ initial, onClose, onDone }: { initial: Partial<Schedule>; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ name: '', channelId: '', cron: '', timezone: 'UTC', enabled: true, ...initial })
  const channels = useAsync(() => api<Channel[]>('/api/channels'), [])
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ local: string }[] | null>(null)
  async function check() {
    setError(null)
    try { setPreview((await api<{ next: { local: string }[] }>('/api/schedules/preview', { body: { ...f, channelId: f.channelId || null } })).next) } catch (e) { setPreview(null); setError((e as Error).message) }
  }
  async function submit(e: FormEvent) {
    e.preventDefault(); setError(null)
    if (!f.channelId) { setError('Choose the channel this schedule runs.'); return }
    try {
      if (initial.id) await api(`/api/schedules/${initial.id}`, { method: 'PUT', body: f })
      else await api('/api/schedules', { body: f })
      onDone()
    } catch (err) { setError((err as Error).message) }
  }
  return (
    <Modal title={initial.id ? 'Edit schedule' : 'New schedule'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <Field label="Name *"><input required value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
        {channels.data && channels.data.length === 0 && <div className="notice">There are no channels in this tenant yet. Create a channel first, then schedule it.</div>}
        <Field label="Channel *"><select required value={f.channelId} onChange={e => setF({ ...f, channelId: e.target.value })}><option value="">Choose…</option>{channels.data?.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="When *" help="Minute, hour, day of month, month, day of week.">
          <input required value={f.cron} onChange={e => setF({ ...f, cron: e.target.value })} />
        </Field>
        <div className="row">{CRON_HINTS.map(([l, c]) => <button type="button" key={c} className="mini" onClick={() => setF({ ...f, cron: c })}>{l}</button>)}</div>
        <Field label="Time zone" help="For example UTC, America/New_York, Europe/London."><input value={f.timezone} onChange={e => setF({ ...f, timezone: e.target.value })} /></Field>
        <label className="check"><input type="checkbox" checked={f.enabled} onChange={e => setF({ ...f, enabled: e.target.checked })} /> Switched on</label>
        <label className="check" title="For daily or weekly jobs that must not be lost"><input type="checkbox" checked={!!f.catchUp} onChange={e => setF({ ...f, catchUp: e.target.checked })} /> Catch up: when the server was down at a run time (up to 24 hours ago), run once when it starts</label>
        <button type="button" onClick={check}>Show the next 5 run times</button>
        {preview && <ul className="small">{preview.map((p, i) => <li key={i}>{p.local}</li>)}</ul>}
        <ErrorText error={error} />
        <button className="primary">Save</button>
      </form>
    </Modal>
  )
}

// ====================== alerts ======================
interface Rule { id: string; name: string; kind: string; channelId?: string | null; threshold: number; windowMinutes: number; cooldownMinutes: number; checkCron?: string | null; timezone: string; webhookUrl?: string | null; emails?: string | null; enabled: boolean; groupIds?: string[]; escalateMinutes?: number | null; escalateGroupIds?: string[]; eachError?: boolean; emailSubject?: string; emailBody?: string; errorMatch?: string; attachMessage?: boolean }
interface ErrorPreview { subject: string; body: string; basedOn: string; defaultSubject: string; defaultBody: string; variables: string[] }
interface AlertEvent { id: number; ruleName: string; at: string; message: string; delivered: string; ackedBy?: string | null; ackedAt?: string | null; ackNote?: string; escalatedAt?: string | null }
interface AlertGroup { id: string; name: string; description: string; emails: string; webhookUrl: string }
interface Kind { kind: string; label: string; help: string }

export function Alerts() {
  const { can } = useAuth()
  const rules = useAsync(() => api<Rule[]>('/api/alerts'), [])
  const events = useAsync(() => api<AlertEvent[]>('/api/alerts/events'), [], 10000)
  const kinds = useAsync(() => api<Kind[]>('/api/alerts/kinds'), [])
  const groups = useAsync(() => api<AlertGroup[]>('/api/alert-groups'), [])
  const [editingGroup, setEditingGroup] = useState<Partial<AlertGroup> | null>(null)
  const [editing, setEditing] = useState<Partial<Rule> | null>(null)
  const [tab, setTab] = useState('rules')
  const [filters, setFilters] = useState(true)

  const ruleCols = useMemo<ColDef<Rule>[]>(() => [
    linkCol<Rule>({ colId: 'name', headerName: 'Name', field: 'name', onOpen: r => can('Admin') && setEditing(r) }),
    plainCol<Rule>({ colId: 'kind', headerName: 'Type', valueGetter: p => kinds.data?.find(k => k.kind === p.data?.kind)?.label ?? p.data?.kind }),
    plainCol<Rule>({ colId: 'limit', headerName: 'Limit', valueGetter: p => (p.data?.eachError ? 'every error, one e-mail each' + (p.data.errorMatch ? ` (matching ${p.data.errorMatch})` : '') : p.data ? `${p.data.threshold} in ${p.data.windowMinutes} min${p.data.checkCron ? `, checked at ${p.data.checkCron}` : ''}` : '') }),
    plainCol<Rule>({ colId: 'notify', headerName: 'Notify', valueGetter: p => ([p.data?.webhookUrl && 'webhook', p.data?.emails, ...(p.data?.groupIds ?? []).map(g => groups.data?.find(x => x.id === g)?.name)].filter(Boolean).join(', ') || 'console only') }),
    plainCol<Rule>({ colId: 'escalate', headerName: 'Escalate', valueGetter: p => (p.data?.escalateMinutes ? `after ${p.data.escalateMinutes} min to ${(p.data.escalateGroupIds ?? []).map(g => groups.data?.find(x => x.id === g)?.name).filter(Boolean).join(', ')}` : '') }),
    tagCol<Rule>({ colId: 'status', headerName: 'Status', valueGetter: p => (p.data?.enabled ? 'ACTIVE' : 'DISABLED'), options: ['ACTIVE', 'DISABLED'] }),
  ], [can, kinds.data, groups.data])
  const eventCols = useMemo<ColDef<AlertEvent>[]>(() => [
    dateCol<AlertEvent>({ colId: 'at', headerName: 'When', field: 'at', sort: 'desc' }),
    textCol<AlertEvent>({ colId: 'rule', headerName: 'Alert', field: 'ruleName' }),
    plainCol<AlertEvent>({ colId: 'message', headerName: 'What happened', field: 'message', flex: 2, minWidth: 260 }),
    tagCol<AlertEvent>({ colId: 'state', headerName: 'State', valueGetter: p => (p.data?.ackedAt ? 'ACKNOWLEDGED' : p.data?.escalatedAt ? 'ESCALATED' : 'OPEN'), options: ['OPEN', 'ESCALATED', 'ACKNOWLEDGED'] }),
    plainCol<AlertEvent>({ colId: 'acked', headerName: 'Seen by', valueGetter: p => (p.data?.ackedBy ? `${p.data.ackedBy}${p.data.ackNote ? ': ' + p.data.ackNote : ''}` : '') }),
    plainCol<AlertEvent>({ colId: 'delivered', headerName: 'Delivered', field: 'delivered' }),
  ], [])
  const groupCols = useMemo<ColDef<AlertGroup>[]>(() => [
    linkCol<AlertGroup>({ colId: 'name', headerName: 'Group', field: 'name', onOpen: g => can('Admin') && setEditingGroup(g) }),
    plainCol<AlertGroup>({ colId: 'emails', headerName: 'E-mail', field: 'emails', flex: 2 }),
    plainCol<AlertGroup>({ colId: 'hook', headerName: 'Chat / webhook', valueGetter: p => (p.data?.webhookUrl ? 'yes' : '') }),
    plainCol<AlertGroup>({ colId: 'desc', headerName: 'Description', field: 'description' }),
  ], [can])
  async function ack(e: AlertEvent) {
    const note = prompt('Acknowledge this alert. Optional note (for example "looking into it"):', '')
    if (note === null) return
    try { await api(`/api/alerts/events/${e.id}/ack`, { body: { note } }); toast.success('Acknowledged. It will not be escalated.'); events.reload() } catch (err) { toast.error((err as Error).message) }
  }
  return (
    <>
      <PageHead title="Alerts">{can('Admin') && <button className="primary" onClick={() => setEditing({ kind: 'errors', threshold: 1, windowMinutes: 60, cooldownMinutes: 60, timezone: 'UTC', enabled: true })}><Icon name="plus" size={16} /> New alert</button>}</PageHead>
      <ErrorText error={rules.error} />
      <Tabs active={tab} onChange={setTab} filtersOn={filters} onToggleFilters={() => setFilters(f => !f)}
        tabs={[{ key: 'rules', label: 'Alert Rules', count: rules.data?.length ?? null }, { key: 'events', label: 'Recent Alerts', count: events.data?.length ?? null }, { key: 'groups', label: 'Alert Groups', count: groups.data?.length ?? null }]} />
      {tab === 'groups' ? <>
        {can('Admin') && <div className="row" style={{ margin: '8px 0' }}><button onClick={() => setEditingGroup({ name: '', emails: '', webhookUrl: '', description: '' })}><Icon name="plus" size={16} /> New group</button></div>}
        <LpGrid<AlertGroup> key="groups" columns={groupCols} rows={groups.data ?? []} rowId={g => g.id} loading={groups.loading} showFilters={filters} storageKey="alert-groups"
          onRowClick={g => can('Admin') && setEditingGroup(g)}
          rowActions={() => [
            { label: 'Edit', icon: 'alerts', hidden: !can('Admin'), onClick: g => setEditingGroup(g) },
            { label: 'Delete', danger: true, hidden: !can('Admin'), onClick: async g => { if (confirm(`Delete group ${g.name}? Alerts that use it stop telling these people.`)) { const r = await api<{ removedFrom: string[] }>(`/api/alert-groups/${g.id}`, { method: 'DELETE' }); toast.success(r.removedFrom.length ? `Deleted and removed from: ${r.removedFrom.join(', ')}.` : 'Group deleted.'); groups.reload(); rules.reload() } } },
          ]}
          empty={{ title: 'No alert groups', text: 'A group is a list of people and a Teams channel that many alerts can tell, for example "Night support" or "Lab team".' }} />
      </>
      : tab === 'rules'
        ? <LpGrid<Rule> key="rules" columns={ruleCols} rows={rules.data ?? []} rowId={r => r.id} loading={rules.loading} showFilters={filters} storageKey="alert-rules"
            onRowClick={r => can('Admin') && setEditing(r)}
            rowActions={() => [
              { label: 'Check now', icon: 'refresh', hidden: !can('Editor'), onClick: async r => { const x = await api<{ message: string; wouldFire: boolean }>(`/api/alerts/${r.id}/test`, { method: 'POST', body: {} }); toast[x.wouldFire ? 'warning' : 'success'](x.message, r.name) } },
              { label: 'Edit', icon: 'alerts', hidden: !can('Admin'), onClick: r => setEditing(r) },
              { label: 'Delete', danger: true, hidden: !can('Admin'), onClick: async r => { if (confirm('Delete this alert?')) { await api(`/api/alerts/${r.id}`, { method: 'DELETE' }); toast.success('Alert deleted.'); rules.reload() } } },
            ]}
            empty={{ title: 'No alerts yet', text: 'Alerts tell you when something goes wrong, by email or chat.' }} />
        : <LpGrid<AlertEvent> key="events" columns={eventCols} rows={events.data ?? []} rowId={r => String(r.id)} loading={events.loading} showFilters={filters} storageKey="alert-events"
            rowActions={e => [{ label: 'Acknowledge', icon: 'check', hidden: !can('Editor') || !!e.ackedAt, onClick: ack }]}
            empty={{ title: 'Nothing has fired' }} />}
      {editing && kinds.data && <AlertForm initial={editing} kinds={kinds.data} groups={groups.data ?? []} onClose={() => setEditing(null)} onDone={() => { setEditing(null); toast.success('Alert saved.'); rules.reload() }} />}
      {editingGroup && <GroupForm initial={editingGroup} onClose={() => setEditingGroup(null)} onDone={() => { setEditingGroup(null); toast.success('Group saved.'); groups.reload() }} />}
    </>
  )
}
function GroupForm({ initial, onClose, onDone }: { initial: Partial<AlertGroup>; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState<Partial<AlertGroup>>(initial)
  const [error, setError] = useState<string | null>(null)
  async function submit(e: FormEvent) {
    e.preventDefault(); setError(null)
    try {
      if (initial.id) await api(`/api/alert-groups/${initial.id}`, { method: 'PUT', body: f }); else await api('/api/alert-groups', { body: f })
      onDone()
    } catch (err) { setError((err as Error).message) }
  }
  return (
    <Modal title={initial.id ? 'Edit alert group' : 'New alert group'} onClose={onClose}>
      <form className="stack" onSubmit={submit} data-testid="group-form">
        <Field label="Name *"><input required value={f.name ?? ''} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Night support" /></Field>
        <Field label="E-mail addresses" help="One per line or comma separated."><textarea rows={3} value={f.emails ?? ''} onChange={e => setF({ ...f, emails: e.target.value })} /></Field>
        <Field label="Microsoft Teams or chat webhook URL"><input value={f.webhookUrl ?? ''} onChange={e => setF({ ...f, webhookUrl: e.target.value })} /></Field>
        <Field label="Description"><input value={f.description ?? ''} onChange={e => setF({ ...f, description: e.target.value })} /></Field>
        <ErrorText error={error} />
        <button className="primary">Save</button>
      </form>
    </Modal>
  )
}

function GroupPicker({ label, help, value, groups, onChange }: { label: string; help?: string; value: string[]; groups: AlertGroup[]; onChange: (v: string[]) => void }) {
  return (
    <Field label={label} help={help}>
      <div className="row wrap">
        {groups.length === 0 && <span className="small muted">No groups yet (Alert Groups tab).</span>}
        {groups.map(g => <label key={g.id} className="check"><input type="checkbox" checked={value.includes(g.id)} onChange={e => onChange(e.target.checked ? [...value, g.id] : value.filter(x => x !== g.id))} /> {g.name}</label>)}
      </div>
    </Field>
  )
}

function AlertForm({ initial, kinds, groups, onClose, onDone }: { initial: Partial<Rule>; kinds: Kind[]; groups: AlertGroup[]; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState<Partial<Rule>>({ name: '', ...initial })
  const channels = useAsync(() => api<Channel[]>('/api/channels'), [])
  const [error, setError] = useState<string | null>(null)
  const kind = kinds.find(k => k.kind === f.kind)
  async function submit(e: FormEvent) {
    e.preventDefault(); setError(null)
    try {
      const body = { ...f, channelId: f.channelId || null, checkCron: f.checkCron || null }
      if (initial.id) await api(`/api/alerts/${initial.id}`, { method: 'PUT', body }); else await api('/api/alerts', { body })
      onDone()
    } catch (err) { setError((err as Error).message) }
  }
  const num = (k: keyof Rule) => <input type="number" min={0} value={Number(f[k] ?? 0)} onChange={e => setF({ ...f, [k]: Number(e.target.value) })} />
  const each = f.kind === 'errors' && !!f.eachError
  return (
    <Modal title={initial.id ? 'Edit alert' : 'New alert'} onClose={onClose} wide={each}>
      <form className="stack" onSubmit={submit}>
        <Field label="Name *"><input required value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Tell me when" help={kind?.help}><select value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}>{kinds.map(k => <option key={k.kind} value={k.kind}>{k.label}</option>)}</select></Field>
        <Field label="Channel"><select value={f.channelId ?? ''} onChange={e => setF({ ...f, channelId: e.target.value || null })}><option value="">Any channel</option>{channels.data?.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        {f.kind === 'errors' && <label className="check" data-testid="each-error"><input type="checkbox" checked={!!f.eachError} onChange={e => setF({ ...f, eachError: e.target.checked })} /> Send one e-mail for every error, with the full details (like Mirth error alerts)</label>}
        {!each && <div className="grid2">
          <Field label="Number of messages">{num('threshold')}</Field>
          <Field label="Within the last (minutes)">{num('windowMinutes')}</Field>
          <Field label="Do not repeat for (minutes)">{num('cooldownMinutes')}</Field>
          <Field label="Only check at these times" help="Optional schedule, e.g. 0 6 * * 1-5"><input value={f.checkCron ?? ''} onChange={e => setF({ ...f, checkCron: e.target.value })} /></Field>
        </div>}
        {each && <ErrorMailFields f={f} setF={setF} />}
        {(f.kind === 'process-late' || f.kind === 'process-mismatch') && <Field label="Only these processes or partners" help="Optional regular expression on the process name and partner, for example Order to invoice|BUYER01. Empty = all."><input value={f.errorMatch ?? ''} onChange={e => setF({ ...f, errorMatch: e.target.value })} placeholder="all processes and partners" /></Field>}
        <Field label={each ? 'Time zone for the time in the e-mail' : 'Time zone for the check times'}><input value={f.timezone ?? 'UTC'} onChange={e => setF({ ...f, timezone: e.target.value })} /></Field>
        <Field label="Email addresses" help="Comma separated. Needs an SMTP server set up on the platform."><input value={f.emails ?? ''} onChange={e => setF({ ...f, emails: e.target.value })} /></Field>
        <Field label="Microsoft Teams or chat webhook URL" help="Teams: in the channel choose Workflows, then 'Post to a channel when a webhook request is received', and paste the address here. Older Teams connector addresses (webhook.office.com) and Slack addresses also work. Teams gets a formatted card."><input value={f.webhookUrl ?? ''} placeholder="https://...logic.azure.com/workflows/..." onChange={e => setF({ ...f, webhookUrl: e.target.value })} /></Field>
        <GroupPicker label="Also tell these groups" value={f.groupIds ?? []} groups={groups} onChange={v => setF({ ...f, groupIds: v })} />
        <div className="grid2">
          <Field label="Escalate when nobody acknowledges it within (minutes)" help="Empty = no escalation. Someone acknowledges on the Recent Alerts tab.">
            <input type="number" min={1} value={f.escalateMinutes ?? ''} placeholder="no escalation" onChange={e => setF({ ...f, escalateMinutes: e.target.value === '' ? null : Number(e.target.value) })} />
          </Field>
        </div>
        {f.escalateMinutes != null && <GroupPicker label="Escalate to *" value={f.escalateGroupIds ?? []} groups={groups} onChange={v => setF({ ...f, escalateGroupIds: v })} />}
        <label className="check"><input type="checkbox" checked={!!f.enabled} onChange={e => setF({ ...f, enabled: e.target.checked })} /> Switched on</label>
        <ErrorText error={error} />
        <button className="primary">Save</button>
      </form>
    </Modal>
  )
}

/** Per-error e-mail: filter, attachment, subject and body templates, and a preview built from the latest real error. */
function ErrorMailFields({ f, setF }: { f: Partial<Rule>; setF: (r: Partial<Rule>) => void }) {
  const [preview, setPreview] = useState<ErrorPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [target, setTarget] = useState<'subject' | 'body'>('body')
  const key = JSON.stringify([f.channelId, f.emailSubject, f.emailBody, f.timezone, f.name])
  useEffect(() => {
    const t = setTimeout(() => {
      api<ErrorPreview>('/api/alerts/error-preview', { body: { name: f.name || 'Error alert', kind: 'errors', channelId: f.channelId || null, threshold: 1, windowMinutes: 60, cooldownMinutes: 60, timezone: f.timezone || 'UTC', enabled: true, emailSubject: f.emailSubject ?? '', emailBody: f.emailBody ?? '' } })
        .then(p => { setPreview(p); setError(null) }).catch(e => setError((e as Error).message))
    }, 350)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  const insert = (v: string) => {
    const token = '${' + v + '}'
    if (target === 'subject') setF({ ...f, emailSubject: (f.emailSubject || preview?.defaultSubject || '') + token })
    else setF({ ...f, emailBody: (f.emailBody || preview?.defaultBody || '') + token })
  }
  return (
    <div className="card stack" data-testid="error-mail">
      <div className="grid2">
        <Field label="Only errors that match" help="Optional regular expression on the error text, for example 401|403|refused. Empty = every error.">
          <input value={f.errorMatch ?? ''} onChange={e => setF({ ...f, errorMatch: e.target.value })} placeholder="every error" />
        </Field>
        <Field label="Attachment" help="Off by default: the message may hold patient or business data.">
          <label className="check"><input type="checkbox" checked={!!f.attachMessage} onChange={e => setF({ ...f, attachMessage: e.target.checked })} /> Attach the message (or what the destination tried to send)</label>
        </Field>
      </div>
      <Field label="Subject" help="Empty = the default shown in the preview.">
        <input value={f.emailSubject ?? ''} onFocus={() => setTarget('subject')} onChange={e => setF({ ...f, emailSubject: e.target.value })} placeholder={preview?.defaultSubject} data-testid="error-subject" />
      </Field>
      <Field label="Body" help="Empty = the default. Lines like FILE: ${fileName} are left out when the value is empty.">
        <textarea rows={8} className="mono" value={f.emailBody ?? ''} onFocus={() => setTarget('body')} onChange={e => setF({ ...f, emailBody: e.target.value })} placeholder={preview?.defaultBody} />
      </Field>
      {preview && <div className="row wrap small" data-testid="error-vars"><span className="muted">Insert into the {target}:</span>{preview.variables.map(v => <button key={v} type="button" className="sm" onClick={() => insert(v)}>{'${' + v + '}'}</button>)}</div>}
      <ErrorText error={error} />
      {preview && <div className="stack" data-testid="error-preview">
        <div className="small muted">Preview from {preview.basedOn}</div>
        <div><strong>{preview.subject}</strong></div>
        <pre className="mail-preview">{preview.body}</pre>
      </div>}
    </div>
  )
}

// ====================== import ======================
interface ImportChannel { name: string; description: string; complete: boolean; warnings: string[]; unsupported: string[]; config: { source: { type: string }; destinations: { name: string; type: string }[] } }
interface ImportResponse { channels: ImportChannel[]; created: { name: string; created: boolean; reason?: string }[] }

interface AlertImport { alerts: { name: string; enabled: boolean; emails: string[]; subject: string; channels: string[]; warnings: string[]; created: { id: string; name: string; channel: string; enabled: boolean }[] }[] }
interface TemplateResult { templates: { name: string; description: string; enabled: boolean; warnings: string[]; lines: number }[]; created: number }

export function ImportMirth() {
  const [xml, setXml] = useState('')
  const [files] = useState<{ name: string; xml: string }[]>([])
  const [res, setRes] = useState<ImportResponse | null>(null)
  const [tpl, setTpl] = useState<TemplateResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // a code template library has no channels in it
  const isTemplates = xml.includes('<codeTemplate') && !xml.includes('<sourceConnector')
  // Mirth alerts (Export Alert, or a server backup that also holds channels)
  const [alerts, setAlerts] = useState<AlertImport | null>(null)
  const [picked, setPicked] = useState<File[] | null>(null)
  const texts = files.length > 0 ? files.map(f => f.xml) : [xml]
  const hasAlerts = texts.some(t => t.includes('<alertModel'))
  const onlyAlerts = hasAlerts && !texts.some(t => t.includes('<sourceConnector'))
  async function importAlerts(create: boolean) {
    const all: AlertImport = { alerts: [] }
    for (const t of texts.filter(x => x.includes('<alertModel'))) all.alerts.push(...(await api<AlertImport>('/api/import/mirth-alerts', { body: { xml: t, create } })).alerts)
    setAlerts(all)
    if (create) toast.success(`${all.alerts.reduce((n, a) => n + a.created.length, 0)} alert(s) created: one e-mail per error, like in Mirth.`)
  }
  async function go(create: boolean) {
    setError(null); setBusy(true); setRes(null); setTpl(null); setAlerts(null)
    try {
      if (onlyAlerts) await importAlerts(create)
      else if (isTemplates) { const r = await api<TemplateResult>('/api/import/mirth-code-templates', { body: { xml, create } }); setTpl(r); if (create) toast.success(`${r.created} code template(s) added to the Code library.`) }
      else {
        const list = files.length > 0 ? files : [{ name: 'pasted', xml }]
        const b = await api<{ files: { file: string; error?: string; channels: ImportChannel[]; created: ImportResponse['created'] }[] }>('/api/import/mirth-batch', { body: { files: list, create } })
        const r: ImportResponse = { channels: b.files.flatMap(f => f.channels), created: b.files.flatMap(f => f.created) }
        const bad = b.files.filter(f => f.error)
        if (bad.length) setError(bad.map(f => `${f.file}: ${f.error}`).join(' '))
        setRes(r)
        if (create) toast.success(`${r.created.filter(c => c.created).length} channel(s) created, switched off.`)
        // after the channels, so the alerts find the channels they watch
        if (hasAlerts) await importAlerts(create)
      }
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <>
      <PageHead title="Import from Mirth Connect" />
      <p className="muted">In Mirth, open <em>Channels</em>, select channels and choose <em>Export Channel</em> (or export a channel group). For shared functions use <em>Settings, Code Templates, Export Library</em>. Upload the file here. First press <strong>Check</strong> to see what would be converted. Nothing is created until you press <strong>Create</strong>, and imported channels start switched off.</p>
      <div className="card stack">
        <input type="file" multiple data-testid="import-files" onChange={e => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) setPicked(fs) }} />
        <div className="small muted">Choose any number of files: channel exports, channel groups, a server backup, code template libraries, alert exports, or a ZIP of them. NexBridge recognises each file by its content.</div>
        <textarea className="code" rows={8} value={xml} onChange={e => setXml(e.target.value)} placeholder="…or paste the XML here" spellCheck={false} />
        {(xml || files.length > 0) && <div className="small muted">{files.length > 1 ? `${files.length} files chosen. They are imported together, so channels that send to each other find each other.` : `Detected: ${onlyAlerts ? 'Mirth alerts' : isTemplates ? 'a code template library' : hasAlerts ? 'channels and alerts (server backup)' : 'channel export'}`}</div>}
        <div className="row"><button disabled={(!xml && files.length === 0) || busy} onClick={() => go(false)}>Check</button><button className="primary" disabled={(!xml && files.length === 0) || busy} onClick={() => go(true)}>Create {onlyAlerts ? 'alerts' : isTemplates ? 'code templates' : hasAlerts ? 'channels and alerts' : 'channels'}</button></div>
      </div>
      {picked && <ImportFiles files={picked} onClose={() => setPicked(null)} onDone={() => {}} />}
      <ErrorText error={error} />
      {tpl && (
        <div className="card stack" style={{ marginTop: 12 }}>
          <strong>{tpl.templates.length} code template(s) found</strong>
          {tpl.templates.map((t, i) => (
            <div key={i} className="row between"><span>{t.name} <span className="small muted">{t.lines} line(s)</span></span><Badge status={t.enabled ? 'ACTIVE' : 'DISABLED'} />
              {t.warnings.map((w, k) => <div key={k} className="small notice" style={{ width: '100%' }}>{w}</div>)}</div>
          ))}
        </div>
      )}
      {alerts && (
        <div className="card stack" style={{ marginTop: 12 }} data-testid="alert-import">
          <strong>{alerts.alerts.length} Mirth alert(s) found</strong>
          <p className="small muted">Each becomes an error alert that e-mails every error with its full details, using the Mirth subject and template. Imported channels must exist first so the alert can watch them.</p>
          {alerts.alerts.map((a, i) => (
            <div key={i} className="stack" style={{ borderTop: '1px solid var(--border, #e3e6ea)', paddingTop: 8 }}>
              <div className="row between"><span><strong>{a.name}</strong> <span className="small muted">to {a.emails.join(', ') || 'nobody yet'} · watches {a.channels.join(', ')}</span></span><Badge status={a.enabled ? 'ACTIVE' : 'DISABLED'} /></div>
              {a.subject && <div className="small mono">{a.subject}</div>}
              {a.warnings.length > 0 && <div className="notice"><ul>{a.warnings.map((w, k) => <li key={k}>{w}</li>)}</ul></div>}
              {a.created.map(c => <div key={c.id} className="small">Created "{c.name}" ({c.enabled ? 'switched on' : 'switched off'}).</div>)}
            </div>
          ))}
        </div>
      )}
      {res?.channels.map((c, i) => (
        <div className="card stack" key={i} style={{ marginTop: 12 }}>
          <div className="row between"><strong>{c.name}</strong>{c.complete ? <Badge status="SENT" /> : c.unsupported.length ? <Badge status="ERROR" /> : <Badge status="QUEUED" />}</div>
          <div className="small muted">Source: {c.config.source.type} · Destinations: {c.config.destinations.map(d => `${d.name} (${d.type})`).join(', ') || 'none'}</div>
          {c.unsupported.length > 0 && <div className="error"><strong>Could not convert</strong><ul>{c.unsupported.map((u, k) => <li key={k}>{u}</li>)}</ul></div>}
          {c.warnings.length > 0 && <div className="notice"><strong>Please check</strong><ul>{c.warnings.map((u, k) => <li key={k}>{u}</li>)}</ul></div>}
          {res.created.find(x => x.name.startsWith(c.name)) && <div className="small">{res.created.filter(x => x.name.startsWith(c.name)).map(x => x.created ? `Created "${x.name}" (switched off).` : `Not created: ${x.reason}`).join(' ')}</div>}
        </div>
      ))}
    </>
  )
}
// ====================== assistant ======================
interface Answer { text: string; usedAi: boolean; sources: { title: string; snippet: string }[] }
interface KbDoc { id: string; title: string; source: string; mine: boolean; preview: string }

export function Assistant() {
  const { can } = useAuth()
  const status = useAsync(() => api<{ available: boolean; provider: string; masksData: boolean }>('/api/ai/status'), [])
  const kb = useAsync(() => api<KbDoc[]>('/api/kb'), [])
  const [q, setQ] = useState('')
  const [ans, setAns] = useState<Answer | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [adding, setAdding] = useState(false)
  const [check, setCheck] = useState('')
  const [checkRes, setCheckRes] = useState<{ valid: boolean; plain: string[]; transactions?: { setId: string; control: string }[]; ack?: string } | null>(null)

  async function ask(e: FormEvent) {
    e.preventDefault(); setError(null); setBusy(true)
    try { setAns(await api<Answer>('/api/ai/ask', { body: { question: q } })) } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }
  async function runCheck() {
    setError(null)
    try { setCheckRes(await api('/api/x12/check', { body: { text: check, ackKind: '997' } })) } catch (err) { setError((err as Error).message) }
  }
  return (
    <>
      <PageHead title="Assistant and X12 checker" />
      <div className="notice">{status.data?.available ? `AI assistant is on (${status.data.provider}). ${status.data.masksData ? 'Sample data is masked before it is sent.' : 'Real sample data is sent to the AI service.'}` : 'The AI service is not set up on this server. Search and the X12 checker still work. Ask your administrator to set Ai:Provider.'}</div>
      <ErrorText error={error} />
      <div className="grid2">
        <div className="card stack">
          <h3>Ask about EDI</h3>
          <form className="row" onSubmit={ask}><input style={{ flex: 1 }} placeholder="For example: what does IT107 mean? how do I read an AK5 code?" value={q} onChange={e => setQ(e.target.value)} /><button className="primary" disabled={!q || busy}>Ask</button></form>
          {ans && <div className="stack"><div style={{ whiteSpace: 'pre-wrap' }}>{ans.text}</div>
            {ans.sources.map((s, i) => <details key={i}><summary>{s.title}</summary><pre className="log">{s.snippet}</pre></details>)}</div>}
        </div>
        <div className="card stack">
          <h3>Check an X12 file</h3>
          <textarea className="code" rows={7} value={check} onChange={e => setCheck(e.target.value)} placeholder="Paste an EDI file (ISA…IEA)" spellCheck={false} />
          <button onClick={runCheck} disabled={!check}>Check it</button>
          {checkRes && (checkRes.valid ? <div className="notice">Valid. {checkRes.transactions?.map(t => `${t.setId} #${t.control}`).join(', ')}</div> : <div className="error"><strong>Problems found</strong><ul>{checkRes.plain.map((p, i) => <li key={i}>{p}</li>)}</ul></div>)}
          {checkRes?.ack && <details><summary>The 997 acknowledgment that would be sent</summary><pre className="log">{checkRes.ack}</pre></details>}
        </div>
      </div>
      <div className="row between"><h3>Knowledge base</h3>{can('Admin') && <button onClick={() => setAdding(true)}>Add a document</button>}</div>
      <p className="small muted">The assistant answers from these documents. Add your trading partners' companion guides or your own notes. The built-in X12 reference is included.</p>
      <table><thead><tr><th>Title</th><th>From</th><th></th></tr></thead><tbody>
        {kb.data?.map(d => <tr key={d.id}><td>{d.title}</td><td className="small">{d.mine ? 'Your company' : 'Built in'}</td><td className="actions">{d.mine && can('Admin') && <button className="danger" onClick={async () => { await api(`/api/kb/${d.id}`, { method: 'DELETE' }); kb.reload() }}>Delete</button>}</td></tr>)}
      </tbody></table>
      {adding && <KbForm onClose={() => setAdding(false)} onDone={() => { setAdding(false); kb.reload() }} />}
    </>
  )
}

function KbForm({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [title, setTitle] = useState(''); const [content, setContent] = useState(''); const [error, setError] = useState<string | null>(null)
  return (
    <Modal title="Add a document" onClose={onClose} wide>
      <form className="stack" onSubmit={async e => { e.preventDefault(); try { await api('/api/kb', { body: { title, content } }); onDone() } catch (err) { setError((err as Error).message) } }}>
        <Field label="Title *"><input required value={title} onChange={e => setTitle(e.target.value)} /></Field>
        <input type="file" accept=".txt,.md,.csv,.json,.xml" onChange={e => { const f = e.target.files?.[0]; if (f) { const r = new FileReader(); r.onload = () => { setContent(String(r.result ?? '')); if (!title) setTitle(f.name) }; r.readAsText(f) } }} />
        <Field label="Text *" help="Plain text. Up to 200 KB."><textarea required rows={14} value={content} onChange={e => setContent(e.target.value)} /></Field>
        <ErrorText error={error} />
        <button className="primary">Add</button>
      </form>
    </Modal>
  )
}
