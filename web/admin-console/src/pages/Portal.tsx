import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import type { ColDef } from 'ag-grid-community'
import { api } from '../api'
import { useAuth } from '../auth'
import { dateCol, linkCol, numCol, tagCol, textCol } from '../components/grid/columns'
import { LpGrid } from '../components/grid/LpGrid'
import { Tabs } from '../components/Tabs'
import { toast } from '../components/Toast'
import { ErrorText, Field, Modal, PageHead, fmt, useAsync } from '../ui'
import { FORMAT_LABELS, ParityPanel, TryFile, type Catalog } from './Profiles'

/*
 * Integration Portal: the control plane over partner flows.
 * Onboarding (profile from a template, samples, certification set) -> configuration (connections, routing, delivery,
 * schedule) -> test -> production with a second person's approval and audit -> service levels and held documents.
 */

const STAGES: Record<string, string> = { ONBOARDING: 'Onboarding', CERTIFICATION: 'Certification', TEST: 'In test', PRODUCTION: 'Production' }
const STAGE_COLORS: Record<string, string> = { Onboarding: '#6b7a8c', Certification: '#b26a00', 'In test': '#005390', Production: '#23890b' }

interface FlowRow {
  id: string; name: string; partner: string; document: string; owner: string; stage: string; updatedAt: string
  profile?: { id: string; name: string; status: string; approvedVersion?: number | null } | null
  test?: string | null; production?: string | null; held: number; slo: string
}

export function Portal() {
  const nav = useNavigate()
  const { can } = useAuth()
  const flows = useAsync(() => api<FlowRow[]>('/api/portal/flows'), [], 20000)
  const [creating, setCreating] = useState(false)
  const rows = flows.data ?? []
  const by = (s: string) => rows.filter(r => r.stage === s).length
  const cols = useMemo<ColDef<FlowRow>[]>(() => [
    linkCol<FlowRow>({ colId: 'name', headerName: 'Flow', field: 'name', onOpen: r => nav(`/portal/flows/${r.id}`), sub: r => r.partner, minWidth: 240 }),
    tagCol<FlowRow>({ colId: 'stage', headerName: 'Stage', valueGetter: p => STAGES[p.data?.stage ?? ''] ?? p.data?.stage, options: Object.values(STAGES), colors: STAGE_COLORS }),
    tagCol<FlowRow>({ colId: 'slo', headerName: 'Service level', valueGetter: p => ({ met: 'Met', breached: 'Missed', 'no-data': 'No data yet' } as Record<string, string>)[p.data?.slo ?? ''] ?? '', options: ['Met', 'Missed', 'No data yet'], colors: { Met: '#23890b', Missed: '#c62828', 'No data yet': '#6b7a8c' } }),
    numCol<FlowRow>({ colId: 'held', headerName: 'Held', field: 'held' }),
    textCol<FlowRow>({ colId: 'profile', headerName: 'Profile', valueGetter: p => p.data?.profile ? `${p.data.profile.approvedVersion ? 'v' + p.data.profile.approvedVersion : 'not approved'}` : '-' }),
    textCol<FlowRow>({ colId: 'owner', headerName: 'Owner', field: 'owner' }),
    dateCol<FlowRow>({ colId: 'at', headerName: 'Changed', field: 'updatedAt' }),
  ], [nav])
  return (
    <>
      <PageHead title="Integration Portal">{can('Editor') && <button className="primary" onClick={() => setCreating(true)}>Onboard a partner</button>}</PageHead>
      <div className="stats portal-stats">
        {(['ONBOARDING', 'CERTIFICATION', 'TEST', 'PRODUCTION'] as const).map(s => <div key={s} className={`stat ${s === 'PRODUCTION' ? 'ok' : ''}`}><div className="n">{by(s)}</div><div className="l">{STAGES[s]}</div></div>)}
        <button className={`stat as-link ${rows.some(r => r.held > 0) ? 'warn' : ''}`} onClick={() => nav('/held')}><div className="n">{rows.reduce((a, r) => a + r.held, 0)}</div><div className="l">Held documents</div></button>
        <div className={`stat ${rows.some(r => r.slo === 'breached') ? 'bad' : ''}`}><div className="n">{rows.filter(r => r.slo === 'breached').length}</div><div className="l">Missing a service level</div></div>
      </div>
      <ErrorText error={flows.error} />
      <LpGrid<FlowRow> columns={cols} rows={rows} loading={flows.loading} rowId={r => r.id} storageKey="portal-flows" onRowClick={r => nav(`/portal/flows/${r.id}`)}
        empty={{ title: 'No flows yet', text: 'Onboard a partner: a flow takes one partner document from a template to production.' }} />
      {creating && <NewFlow onClose={() => setCreating(false)} onCreated={id => nav(`/portal/flows/${id}`)} />}
    </>
  )
}

function NewFlow({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [partner, setPartner] = useState('')
  const [name, setName] = useState('')
  const [format, setFormat] = useState('x12-810')
  const [error, setError] = useState<string | null>(null)
  async function create() {
    setError(null)
    try { onCreated((await api<{ id: string }>('/api/portal/flows', { body: { partner, name, format } })).id) } catch (e) { setError((e as Error).message) }
  }
  return (
    <Modal title="Onboard a partner" onClose={onClose}>
      <div className="stack">
        <ErrorText error={error} />
        <Field label="Partner *"><input value={partner} onChange={e => setPartner(e.target.value)} aria-label="Partner" autoFocus /></Field>
        <Field label="Flow name" help="Leave empty for '<partner> invoices'."><input value={name} onChange={e => setName(e.target.value)} aria-label="Flow name" /></Field>
        <Field label="The partner sends"><select value={format} onChange={e => setFormat(e.target.value)} aria-label="Format">{Object.entries(FORMAT_LABELS).map(([k, v]) => <option key={k} value={k}>{v} (invoices and credits)</option>)}</select></Field>
        <p className="small muted">A partner profile is created from the template (the usual routines and OnCare&apos;s charge codes). Next you try sample files, build the certification set, connect a test path and ask for production.</p>
        <div className="row"><button className="primary" disabled={!partner.trim()} onClick={create}>Start onboarding</button><button onClick={onClose}>Cancel</button></div>
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ flow page

interface Step { key: string; title: string; done: boolean; detail: string }
interface Connector { type: string; settings: Record<string, string>; name?: string; route?: { field: string; values: string[] } | null }
interface Channel { id: string; name: string; state: string; config: { source: Connector; destinations: Connector[] } }
interface Promotion { id: string; requestedBy: string; requestedAt: string; status: string; decidedBy?: string | null; decidedAt?: string | null; note: string; profileVersion?: number | null; canDecide: boolean }
interface Objective { key: string; name: string; target: string; actual: string; state: string }
interface Slo { deliverWithinMinutes: number; onTimeTargetPct: number; maxErrorPct: number; heldResolveHours: number; windowDays: number }
interface FlowDetail {
  id: string; name: string; partner: string; owner: string; stage: string; createdBy: string; updatedAt: string; slo: Slo
  prodOverrides: { source?: Record<string, string>; destinations?: Record<string, Record<string, string>> }; canRollback: boolean
  profile?: { id: string; name: string; status: string; approvedVersion?: number | null } | null
  test?: Channel | null; production?: Channel | null; steps: Step[]; promotions: Promotion[]
  serviceLevels?: { channel: string; objectives: Objective[] } | null; readyToPromote: boolean
}
type Tab = 'overview' | 'samples' | 'connections' | 'production' | 'slo'

export function FlowPage() {
  const { id } = useParams()
  const nav = useNavigate()
  const f = useAsync(() => api<FlowDetail>(`/api/portal/flows/${id}`), [id])
  const cat = useAsync(() => api<Catalog>('/api/profiles/catalog'), [])
  const [tab, setTab] = useState<Tab>('overview')
  if (!f.data) return <><PageHead title="Flow" /><ErrorText error={f.error} /></>
  const d = f.data
  const next = d.steps.find(s => !s.done)
  return (
    <>
      <PageHead title={d.name}>
        <span className="pill" style={{ borderColor: STAGE_COLORS[STAGES[d.stage]], color: STAGE_COLORS[STAGES[d.stage]] }} data-testid="flow-stage">{STAGES[d.stage]}</span>
        {d.profile && <button onClick={() => nav(`/profiles/${d.profile!.id}`)}>Open the profile</button>}
      </PageHead>
      <ol className="lifecycle" aria-label="Onboarding steps">
        {d.steps.map((s, i) => <li key={s.key} className={s.done ? 'done' : s === next ? 'next' : ''}><span className="ln">{s.done ? '✓' : i + 1}</span><span className="lt">{s.title}</span></li>)}
      </ol>
      <Tabs active={tab} onChange={k => setTab(k as Tab)} tabs={[
        { key: 'overview', label: 'Overview' }, { key: 'samples', label: 'Samples & certification' }, { key: 'connections', label: 'Connections & routing' },
        { key: 'production', label: 'Test to production', count: d.promotions.filter(p => p.status === 'PENDING').length || null }, { key: 'slo', label: 'Service levels' },
      ]} />
      <div style={{ marginTop: 12 }}>
        {tab === 'overview' && <Overview d={d} onGo={k => setTab(k)} />}
        {tab === 'samples' && d.profile && cat.data && <div className="stack"><TryFile id={d.profile.id} dirty={false} /><ParityPanel id={d.profile.id} cat={cat.data} /></div>}
        {tab === 'connections' && <Connections d={d} onSaved={f.reload} />}
        {tab === 'production' && <Production d={d} onChanged={f.reload} />}
        {tab === 'slo' && <ServiceLevels d={d} onSaved={f.reload} />}
      </div>
    </>
  )
}

function Overview({ d, onGo }: { d: FlowDetail; onGo: (t: Tab) => void }) {
  const where: Record<string, Tab> = { profile: 'samples', certification: 'samples', approved: 'samples', test: 'connections', golive: 'samples', production: 'production' }
  return (
    <div className="stack" data-testid="flow-overview">
      <div className="card stack">
        <h3 style={{ margin: 0 }}>Where this flow stands</h3>
        <ul className="checklist">{d.steps.map(s => (
          <li key={s.key} className={s.done ? 'ok' : 'no'}><span aria-hidden>{s.done ? '✓' : '○'}</span>
            <span><b>{s.title}.</b> <span className="muted">{s.detail}</span> {!s.done && <button className="sm" onClick={() => onGo(where[s.key])}>Go there</button>}</span></li>
        ))}</ul>
      </div>
      <div className="grid2">
        <div className="card stack"><h4 style={{ margin: 0 }}>Test path</h4>{d.test ? <ChannelLine c={d.test} /> : <p className="muted small">Not connected yet.</p>}</div>
        <div className="card stack"><h4 style={{ margin: 0 }}>Production path</h4>{d.production ? <ChannelLine c={d.production} /> : <p className="muted small">Not in production yet.</p>}</div>
      </div>
      {d.serviceLevels && <SloTable objectives={d.serviceLevels.objectives} where={d.serviceLevels.channel} />}
    </div>
  )
}

function ChannelLine({ c }: { c: Channel }) {
  const nav = useNavigate()
  return (
    <div className="small stack">
      <div><b>{c.name}</b> <span className={`pill sm ${c.state === 'DEPLOYED' ? 'good' : ''}`}>{c.state === 'DEPLOYED' ? 'Running' : 'Stopped'}</span></div>
      <div className="muted">From {c.config.source.type} to {c.config.destinations.map(x => `${x.name} (${x.type}${x.route?.values.length ? `, only ${x.route.values.join('/')}` : ''})`).join(', ')}</div>
      <div className="row"><button className="sm" onClick={() => nav(`/channels/${c.id}`)}>Open the channel (test connections)</button><button className="sm" onClick={() => nav(`/messages?channelId=${c.id}`)}>Messages</button></div>
    </div>
  )
}

function SloTable({ objectives, where }: { objectives: Objective[]; where: string }) {
  return (
    <div className="card stack" data-testid="slo-table">
      <h4 style={{ margin: 0 }}>Service levels <span className="muted small">measured on the {where} path</span></h4>
      <table className="dense"><thead><tr><th>Objective</th><th>Target</th><th>Now</th><th></th></tr></thead>
        <tbody>{objectives.map(o => <tr key={o.key}><td>{o.name}</td><td>{o.target}</td><td>{o.actual}</td>
          <td><span className={`pill sm ${o.state === 'met' ? 'good' : o.state === 'breached' ? 'bad' : ''}`}>{o.state === 'met' ? 'Met' : o.state === 'breached' ? 'Missed' : 'No data'}</span></td></tr>)}</tbody></table>
    </div>
  )
}

/** Inbound connection with its schedule, and the deliveries with their routing. Saving (re)creates and starts the test channel. */
function Connections({ d, onSaved }: { d: FlowDetail; onSaved: () => void }) {
  const t = d.test?.config
  const [src, setSrc] = useState<Connector>(t?.source ?? { type: 'sftp', settings: { host: '', port: '22', username: '', password: '', remoteDirectory: '/outbound', pattern: '*', pollSeconds: '300' } })
  const [dests, setDests] = useState<Connector[]>(t?.destinations ?? [{ name: 'OnCare', type: 'http', settings: { url: '', method: 'POST', contentType: 'application/json', authType: 'bearer', token: '' }, route: { field: 'customer.platform', values: ['OnCare'] } }])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const s = (k: string) => src.settings[k] ?? ''
  const setS = (k: string, v: string) => setSrc({ ...src, settings: { ...src.settings, [k]: v } })
  async function save() {
    setBusy(true); setError(null)
    try { await api(`/api/portal/flows/${d.id}/test-channel`, { body: { source: src, destinations: dests.map(x => ({ ...x, enabled: true })) } }); toast.success('Test path saved and started.'); onSaved() }
    catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="stack" data-testid="flow-connections">
      <ErrorText error={error} />
      <div className="card stack">
        <h3 style={{ margin: 0 }}>Where the partner&apos;s documents arrive</h3>
        <div className="choice-row">{([['sftp', 'SFTP server'], ['ftp', 'FTP / FTPS'], ['file', 'A folder'], ['http', 'The partner posts them (HTTPS)']] as const).map(([k, l]) =>
          <label key={k} className={`choice ${src.type === k ? 'on' : ''}`}><input type="radio" name="src" checked={src.type === k} onChange={() => setSrc({ type: k, settings: k === 'http' ? { apiKey: crypto.randomUUID().replace(/-/g, '') } : k === 'file' ? { directory: 'inbox', pattern: '*', pollSeconds: '60' } : { host: '', port: k === 'sftp' ? '22' : '21', username: '', password: '', remoteDirectory: '/', pattern: '*', pollSeconds: '300' } })} /> {l}</label>)}</div>
        {(src.type === 'sftp' || src.type === 'ftp') && <div className="grid2">
          <Field label="Server"><input value={s('host')} onChange={e => setS('host', e.target.value)} aria-label="Server" /></Field>
          <Field label="Port"><input value={s('port')} onChange={e => setS('port', e.target.value)} /></Field>
          <Field label="User name"><input value={s('username')} onChange={e => setS('username', e.target.value)} aria-label="User name" /></Field>
          <Field label="Password"><input type="password" value={s('password')} onChange={e => setS('password', e.target.value)} autoComplete="new-password" /></Field>
          <Field label="Folder"><input value={s('remoteDirectory')} onChange={e => setS('remoteDirectory', e.target.value)} /></Field>
          <Field label="File names"><input value={s('pattern')} onChange={e => setS('pattern', e.target.value)} placeholder="*" /></Field>
        </div>}
        {src.type === 'file' && <div className="grid2"><Field label="Folder"><input value={s('directory')} onChange={e => setS('directory', e.target.value)} aria-label="Inbound folder" /></Field><Field label="File names"><input value={s('pattern')} onChange={e => setS('pattern', e.target.value)} /></Field></div>}
        {src.type === 'http' && <p className="small muted">The partner posts each document with the key in the X-Api-Key header. The address is shown on the channel.</p>}
        {src.type !== 'http' && <div className="grid2">
          <Field label="Check every (seconds)"><input type="number" min={0} value={s('pollSeconds')} onChange={e => setS('pollSeconds', e.target.value)} /></Field>
          <Field label="Or at these times (schedule)" help="For example 0 6,10,14,18 * * * = four pickups a day."><input value={s('cron')} onChange={e => setS('cron', e.target.value)} placeholder="optional" aria-label="Schedule" /></Field>
        </div>}
      </div>
      <div className="card stack">
        <h3 style={{ margin: 0 }}>Where documents go, and which ones</h3>
        {dests.map((x, i) => {
          const up = (p: Partial<Connector>) => setDests(dests.map((y, j) => j === i ? { ...y, ...p } : y))
          const set = (k: string, v: string) => up({ settings: { ...x.settings, [k]: v } })
          return (
            <div key={i} className="dest-card stack">
              <div className="row between"><input value={x.name ?? ''} onChange={e => up({ name: e.target.value })} aria-label="Delivery name" style={{ maxWidth: 240 }} />
                <button className="sm danger" disabled={dests.length === 1} onClick={() => setDests(dests.filter((_, j) => j !== i))}>Remove</button></div>
              <div className="grid2">
                <Field label="Deliver by"><select value={x.type} onChange={e => up({ type: e.target.value, settings: e.target.value === 'file' ? { directory: 'outbox', fileName: '{{messageId}}.json' } : e.target.value === 'sftp' ? { host: '', port: '22', username: '', password: '', remoteDirectory: '/' } : { url: '', method: 'POST', contentType: 'application/json', authType: 'bearer', token: '' } })}>
                  <option value="http">Web service (HTTPS)</option><option value="sftp">SFTP</option><option value="file">A folder</option></select></Field>
                {x.type === 'http' && <><Field label="Address"><input value={x.settings.url ?? ''} onChange={e => set('url', e.target.value)} placeholder="https://..." aria-label="Delivery address" /></Field>
                  <Field label="Access token"><input type="password" value={x.settings.token ?? ''} onChange={e => set('token', e.target.value)} autoComplete="new-password" /></Field></>}
                {x.type === 'file' && <Field label="Folder"><input value={x.settings.directory ?? ''} onChange={e => set('directory', e.target.value)} aria-label="Delivery folder" /></Field>}
                {x.type === 'sftp' && <><Field label="Server"><input value={x.settings.host ?? ''} onChange={e => set('host', e.target.value)} /></Field><Field label="User name"><input value={x.settings.username ?? ''} onChange={e => set('username', e.target.value)} /></Field>
                  <Field label="Password"><input type="password" value={x.settings.password ?? ''} onChange={e => set('password', e.target.value)} autoComplete="new-password" /></Field><Field label="Folder"><input value={x.settings.remoteDirectory ?? ''} onChange={e => set('remoteDirectory', e.target.value)} /></Field></>}
                <Field label="Only documents where" help="Routing by configuration. Leave the values empty to send every document.">
                  <div className="row">
                    <select value={x.route?.field ?? 'customer.platform'} onChange={e => up({ route: { field: e.target.value, values: x.route?.values ?? [] } })} aria-label="Route field">
                      <option value="customer.platform">platform is</option><option value="customer.customerCode">customer code is</option><option value="customer.tenantId">tenant is</option><option value="shipTo.id">ship-to account is</option><option value="documentType">document type is</option>
                    </select>
                    <input value={(x.route?.values ?? []).join(', ')} onChange={e => up({ route: { field: x.route?.field ?? 'customer.platform', values: e.target.value.split(',').map(v => v.trim()).filter(Boolean) } })} placeholder="OnCare, Hybrent" aria-label="Route values" style={{ flex: 1 }} />
                  </div>
                </Field>
              </div>
            </div>
          )
        })}
        <div className="row"><button className="sm" onClick={() => setDests([...dests, { name: `Delivery ${dests.length + 1}`, type: 'file', settings: { directory: 'outbox', fileName: '{{messageId}}.json' }, route: { field: 'customer.platform', values: [] } }])}>Add a delivery</button></div>
      </div>
      <div className="row"><button className="primary" disabled={busy || !d.profile} onClick={save}>{d.test ? 'Save and restart the test path' : 'Create and start the test path'}</button>
        <span className="small muted">Runs approved profile version {d.profile?.approvedVersion ?? '(none yet: documents will be held)'}. Test the connections on the channel page.</span></div>
    </div>
  )
}

/** Production settings that replace the test ones, the promotion request, its approval by someone else, and rollback. */
function Production({ d, onChanged }: { d: FlowDetail; onChanged: () => void }) {
  const [over, setOver] = useState(JSON.stringify(d.prodOverrides ?? {}, null, 2))
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const pending = d.promotions.find(p => p.status === 'PENDING')
  async function run(path: string, body: unknown, ok: string, method?: string) {
    setError(null)
    try { await api(`/api/portal/flows/${d.id}${path}`, { method, body }); toast.success(ok); setNote(''); onChanged() } catch (e) { setError((e as Error).message) }
  }
  const destNames = d.test?.config.destinations.map(x => x.name) ?? []
  return (
    <div className="stack" data-testid="flow-production">
      <ErrorText error={error} />
      <div className="card stack">
        <h3 style={{ margin: 0 }}>Production connection settings</h3>
        <p className="small muted">Production runs exactly the tested configuration. Only these settings change, for example the production address or folder. Format: {'{ "source": { "host": "..." }, "destinations": { "'}{destNames[0] ?? 'OnCare'}{'": { "url": "..." } } }'}</p>
        <textarea className="code" rows={6} value={over} onChange={e => setOver(e.target.value)} spellCheck={false} aria-label="Production settings" />
        <div className="row"><button onClick={() => { try { run('', { prodOverrides: JSON.parse(over) }, 'Production settings saved.', 'PUT') } catch { setError('The settings are not valid JSON.') } }}>Save production settings</button></div>
      </div>
      <div className="card stack">
        <h3 style={{ margin: 0 }}>Move to production</h3>
        {!d.readyToPromote && <p className="small bad-text">Not ready: {d.steps.slice(0, 5).filter(s => !s.done).map(s => s.title).join(', ')}.</p>}
        {pending ? (
          <div className="verdict warn" data-testid="pending-promotion"><strong>Waiting for approval.</strong> <span>Requested by {pending.requestedBy} on {fmt(pending.requestedAt)} (profile v{pending.profileVersion}). {pending.note}</span>
            {pending.canDecide ? <div className="row" style={{ flexBasis: '100%' }}>
              <input value={note} onChange={e => setNote(e.target.value)} placeholder="Note (required to reject)" aria-label="Decision note" style={{ flex: 1, minWidth: 200 }} />
              <button className="primary" onClick={() => run(`/promotions/${pending.id}/approve`, { note }, 'Approved: production is running the tested configuration.')}>Approve and switch</button>
              <button disabled={!note.trim()} onClick={() => run(`/promotions/${pending.id}/reject`, { note }, 'Sent back.')}>Reject</button>
            </div> : <span className="small" style={{ flexBasis: '100%' }}>A second person must approve it.</span>}
          </div>
        ) : (
          <div className="row"><input value={note} onChange={e => setNote(e.target.value)} placeholder="What changes, for example NHCA wave 1" aria-label="Promotion note" style={{ flex: 1, minWidth: 200 }} />
            <button className="primary" disabled={!d.readyToPromote} onClick={() => run('/promote', { note }, 'Requested. A second person must approve it.')}>Ask to move to production</button></div>
        )}
        {d.canRollback && <div className="row"><input value={note} onChange={e => setNote(e.target.value)} placeholder="Why roll back?" aria-label="Rollback note" style={{ flex: 1, minWidth: 200 }} />
          <button className="danger" disabled={!note.trim()} onClick={() => run('/rollback', { note }, 'Rolled back to the previous production configuration.')}>Roll back</button></div>}
      </div>
      <div className="card stack">
        <h4 style={{ margin: 0 }}>History</h4>
        {d.promotions.length === 0 ? <p className="muted small">No requests yet.</p> :
          <table className="dense"><thead><tr><th>Requested</th><th>By</th><th>Profile</th><th>Status</th><th>Decided by</th><th>Note</th></tr></thead>
            <tbody>{d.promotions.map(p => <tr key={p.id}><td>{fmt(p.requestedAt)}</td><td>{p.requestedBy}</td><td>v{p.profileVersion}</td><td>{p.status.replace('_', ' ').toLowerCase()}</td><td>{p.decidedBy ?? ''}</td><td className="small">{p.note}</td></tr>)}</tbody></table>}
      </div>
    </div>
  )
}

function ServiceLevels({ d, onSaved }: { d: FlowDetail; onSaved: () => void }) {
  const [s, setS] = useState<Slo>(d.slo)
  const [owner, setOwner] = useState(d.owner)
  const [error, setError] = useState<string | null>(null)
  async function save() {
    setError(null)
    try { await api(`/api/portal/flows/${d.id}`, { method: 'PUT', body: { slo: s, owner } }); toast.success('Service levels saved.'); onSaved() } catch (e) { setError((e as Error).message) }
  }
  const n = (k: keyof Slo) => (e: React.ChangeEvent<HTMLInputElement>) => setS({ ...s, [k]: Number(e.target.value) })
  return (
    <div className="stack" data-testid="flow-slo">
      {d.serviceLevels ? <SloTable objectives={d.serviceLevels.objectives} where={d.serviceLevels.channel} /> : <p className="muted">Measured once the flow has a test or production path.</p>}
      <div className="card stack">
        <ErrorText error={error} />
        <div className="grid2">
          <Field label="Flow owner"><input value={owner} onChange={e => setOwner(e.target.value)} aria-label="Flow owner" /></Field>
          <Field label="Measure over (days)"><input type="number" min={1} max={90} value={s.windowDays} onChange={n('windowDays')} /></Field>
          <Field label="Delivered within (minutes)"><input type="number" min={1} value={s.deliverWithinMinutes} onChange={n('deliverWithinMinutes')} aria-label="Delivered within" /></Field>
          <Field label="On time at least (%)"><input type="number" min={0} max={100} step="0.1" value={s.onTimeTargetPct} onChange={n('onTimeTargetPct')} /></Field>
          <Field label="Failed messages at most (%)"><input type="number" min={0} max={100} step="0.1" value={s.maxErrorPct} onChange={n('maxErrorPct')} /></Field>
          <Field label="Held documents resolved within (hours)"><input type="number" min={1} max={720} value={s.heldResolveHours} onChange={n('heldResolveHours')} /></Field>
        </div>
        <p className="small muted">Add an alert of type &quot;A flow misses its service level&quot; on the Alerts page to be told in Teams or by e-mail.</p>
        <div className="row"><button className="primary" onClick={save}>Save</button></div>
      </div>
    </div>
  )
}
