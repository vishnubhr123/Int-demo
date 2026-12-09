import { useEffect, useMemo, useState, type FormEvent } from 'react'
import type { ColDef } from 'ag-grid-community'
import { api } from '../api'
import { useAuth } from '../auth'
import { dateCol, plainCol, selectCol, tagCol, textCol } from '../components/grid/columns'
import { LpGrid } from '../components/grid/LpGrid'
import { Icon } from '../components/Icon'
import { Tabs } from '../components/Tabs'
import { toast } from '../components/Toast'
import { ErrorText, Field, Modal, PageHead, useAsync } from '../ui'

interface User { mfaEnabled?: boolean; id: string; email: string; displayName: string; role: string; enabled: boolean; lastLoginAt?: string; lockedUntil?: string ; firstName?: string; lastName?: string; phone?: string; organization?: string; description?: string }
interface Tenant { id: string; name: string; slug: string; enabled: boolean; createdAt: string }
interface Audit { id: number; userEmail: string; action: string; entityType: string; entityId: string; at: string; ip: string }

const userStatus = (u: User) => (u.lockedUntil && new Date(u.lockedUntil) > new Date() ? 'LOCKED' : u.enabled ? 'ACTIVE' : 'DISABLED')

export function Users() {
  const { me } = useAuth()
  const { data, error, reload, loading } = useAsync(() => api<User[]>('/api/users'), [])
  const [creating, setCreating] = useState(false)
  const [resetFor, setResetFor] = useState<User | null>(null)
  const [profileFor, setProfileFor] = useState<User | null>(null)
  const [tab, setTab] = useState('all')
  const [filters, setFilters] = useState(true)
  const roles = me?.role === 'SuperAdmin' ? ['Viewer', 'Editor', 'TenantAdmin', 'SuperAdmin'] : ['Viewer', 'Editor', 'TenantAdmin']
  const all = data ?? []
  const rows = tab === 'all' ? all : all.filter(u => userStatus(u) === tab)

  async function update(u: User, patch: Partial<User>, done: string) {
    try { await api(`/api/users/${u.id}`, { method: 'PUT', body: { displayName: u.displayName, role: u.role, enabled: u.enabled, ...patch } }); toast.success(done); reload() }
    catch (e) { toast.error((e as Error).message, 'Could not update the user') }
  }
  const cols = useMemo<ColDef<User>[]>(() => [
    textCol<User>({ colId: 'name', headerName: 'Name', field: 'displayName', cellStyle: { fontWeight: 700 } }),
    textCol<User>({ colId: 'email', headerName: 'Email', field: 'email' }),
    textCol<User>({ colId: 'fullName', headerName: 'First and last name', valueGetter: p => [p.data?.firstName, p.data?.lastName].filter(Boolean).join(' ') }),
    textCol<User>({ colId: 'organization', headerName: 'Organization', field: 'organization' }),
    textCol<User>({ colId: 'phone', headerName: 'Phone', field: 'phone', hide: true }),
    textCol<User>({ colId: 'description', headerName: 'Description', field: 'description', hide: true }),
    tagCol<User>({ colId: 'role', headerName: 'Role', field: 'role', options: roles, colors: { Viewer: '#6b7280', Editor: '#005390', TenantAdmin: '#23890b', SuperAdmin: '#b54708' } }),
    tagCol<User>({ colId: 'status', headerName: 'Status', valueGetter: p => (p.data ? userStatus(p.data) : ''), options: ['ACTIVE', 'LOCKED', 'DISABLED'] }),
    dateCol<User>({ colId: 'last', headerName: 'Last sign-in', field: 'lastLoginAt' }),
    tagCol<User>({ colId: 'mfa', headerName: 'Two-step', valueGetter: p => (p.data?.mfaEnabled ? 'On' : 'Off'), options: ['On', 'Off'], colors: { On: '#23890b', Off: '#6b7280' } }),
  ], [roles.join('|')])  // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <PageHead title="Users"><button className="primary" onClick={() => setCreating(true)}><Icon name="plus" size={16} /> Add user</button></PageHead>
      <ErrorText error={error} />
      <Tabs active={tab} onChange={setTab} filtersOn={filters} onToggleFilters={() => setFilters(f => !f)}
        tabs={[{ key: 'all', label: 'All Users', count: all.length }, { key: 'ACTIVE', label: 'Active', count: all.filter(u => userStatus(u) === 'ACTIVE').length },
          { key: 'LOCKED', label: 'Locked', count: all.filter(u => userStatus(u) === 'LOCKED').length }, { key: 'DISABLED', label: 'Disabled', count: all.filter(u => userStatus(u) === 'DISABLED').length }]} />
      <LpGrid<User> columns={cols} rows={rows} rowId={r => r.id} loading={loading} showFilters={filters} storageKey="users"
        rowActions={u => [
          ...roles.filter(r => r !== u.role && u.id !== me?.id).map(r => ({ label: `Make ${r}`, icon: 'users', onClick: (x: User) => update(x, { role: r }, `${x.email} is now ${r}.`) })),
          { label: u.enabled ? 'Disable' : 'Enable', icon: 'stop', hidden: u.id === me?.id, onClick: x => update(x, { enabled: !x.enabled }, x.enabled ? 'User disabled.' : 'User enabled.') },
          { label: 'Reset password', icon: 'key', onClick: x => setResetFor(x) },
          { label: 'Reset two-step sign-in', icon: 'key', hidden: !u.mfaEnabled, onClick: async x => {
            if (!confirm(`Switch off two-step sign-in for ${x.email}? They can then sign in with the password only and set it up again.`)) return
            try { await api(`/api/users/${x.id}/mfa/reset`, { method: 'POST' }); toast.success('Two-step sign-in was reset.'); reload() } catch (e) { toast.error((e as Error).message) }
          } },
          { label: 'Edit details', icon: 'users', onClick: x => setProfileFor(x) },
        ]}
        empty={{ title: 'No users' }} />
      {creating && <CreateUser roles={roles} onClose={() => setCreating(false)} onDone={() => { setCreating(false); toast.success('User created. They must change the password at first sign-in.'); reload() }} />}
      {resetFor && <ResetPassword user={resetFor} onClose={() => setResetFor(null)} />}
      {profileFor && <EditProfile user={profileFor} onClose={() => setProfileFor(null)} onDone={() => { setProfileFor(null); toast.success('Saved.'); reload() }} />}
    </>
  )
}

function EditProfile({ user, onClose, onDone }: { user: User; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ firstName: user.firstName ?? '', lastName: user.lastName ?? '', phone: user.phone ?? '', organization: user.organization ?? '', description: user.description ?? '' })
  const [error, setError] = useState<string | null>(null)
  async function submit(e: FormEvent) {
    e.preventDefault(); setError(null)
    try { await api(`/api/users/${user.id}/profile`, { method: 'PUT', body: f }); onDone() } catch (err) { setError((err as Error).message) }
  }
  return (
    <Modal title={`Details of ${user.email}`} onClose={onClose}>
      <form className="stack" onSubmit={submit} data-testid="edit-profile">
        <div className="grid2">
          <Field label="First name"><input value={f.firstName} onChange={e => setF({ ...f, firstName: e.target.value })} /></Field>
          <Field label="Last name"><input value={f.lastName} onChange={e => setF({ ...f, lastName: e.target.value })} /></Field>
          <Field label="Phone"><input value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="Organization"><input value={f.organization} onChange={e => setF({ ...f, organization: e.target.value })} /></Field>
        </div>
        <Field label="Description"><textarea rows={3} value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></Field>
        <ErrorText error={error} />
        <button className="primary">Save</button>
      </form>
    </Modal>
  )
}
function CreateUser({ roles, onClose, onDone }: { roles: string[]; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ email: '', displayName: '', role: 'Viewer', password: '' })
  const [error, setError] = useState<string | null>(null)
  async function submit(e: FormEvent) {
    e.preventDefault(); setError(null)
    try { await api('/api/users', { body: f }); onDone() } catch (err) { setError((err as Error).message) }
  }
  return (
    <Modal title="Add user" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <Field label="Name"><input value={f.displayName} onChange={e => setF({ ...f, displayName: e.target.value })} /></Field>
        <Field label="Email *"><input type="email" required value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Role" help="Viewer: read only. Editor: can build and run channels and mappings. TenantAdmin: also publishes mappings and manages users."><select value={f.role} onChange={e => setF({ ...f, role: e.target.value })}>{roles.map(r => <option key={r}>{r}</option>)}</select></Field>
        <Field label="Temporary password *" help="12+ characters with upper, lower, digit and symbol. The user must change it at first sign-in."><input type="text" required value={f.password} onChange={e => setF({ ...f, password: e.target.value })} autoComplete="off" /></Field>
        <ErrorText error={error} />
        <button className="primary">Create user</button>
      </form>
    </Modal>
  )
}

function ResetPassword({ user, onClose }: { user: User; onClose: () => void }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  async function submit(e: FormEvent) {
    e.preventDefault(); setError(null)
    try { await api(`/api/users/${user.id}/reset-password`, { body: { password } }); toast.success(`${user.email} must choose a new password at the next sign-in.`); onClose() } catch (err) { setError((err as Error).message) }
  }
  return (
    <Modal title={`Reset password: ${user.email}`} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <Field label="Temporary password"><input required value={password} onChange={e => setPassword(e.target.value)} autoComplete="off" /></Field>
        <ErrorText error={error} />
        <button className="primary">Reset</button>
      </form>
    </Modal>
  )
}

export function Tenants() {
  const { setTenantOverride, tenantOverride } = useAuth()
  const { data, error, reload, loading } = useAsync(() => api<Tenant[]>('/api/tenants'), [])
  const [creating, setCreating] = useState(false)
  const [filters, setFilters] = useState(true)
  const [limits, setLimits] = useState<Tenant | null>(null)

  async function toggle(t: Tenant) {
    try { await api(`/api/tenants/${t.id}/enabled`, { method: 'PUT', body: { enabled: !t.enabled } }); toast.success(t.enabled ? 'Tenant disabled.' : 'Tenant enabled.'); reload() } catch (e) { toast.error((e as Error).message) }
  }
  const cols = useMemo<ColDef<Tenant>[]>(() => [
    textCol<Tenant>({ colId: 'name', headerName: 'Company', field: 'name', cellStyle: { fontWeight: 700 } }),
    textCol<Tenant>({ colId: 'slug', headerName: 'Short name', field: 'slug' }),
    tagCol<Tenant>({ colId: 'status', headerName: 'Status', valueGetter: p => (p.data?.enabled ? 'ACTIVE' : 'DISABLED'), options: ['ACTIVE', 'DISABLED'] }),
    dateCol<Tenant>({ colId: 'created', headerName: 'Created', field: 'createdAt' }),
  ], [])
  return (
    <>
      <PageHead title="Tenants"><button className="primary" onClick={() => setCreating(true)}><Icon name="plus" size={16} /> New tenant</button></PageHead>
      <ErrorText error={error} />
      <Tabs active="all" onChange={() => {}} filtersOn={filters} onToggleFilters={() => setFilters(f => !f)} tabs={[{ key: 'all', label: 'All Tenants', count: data?.length ?? null }]} />
      <LpGrid<Tenant> columns={cols} rows={data ?? []} rowId={r => r.id} loading={loading} showFilters={filters} storageKey="tenants"
        rowActions={t => [
          { label: tenantOverride === t.id ? 'Stop working in this tenant' : 'Work in this tenant', icon: 'tenants', onClick: x => setTenantOverride(tenantOverride === x.id ? null : x.id) },
          { label: t.enabled ? 'Disable' : 'Enable', icon: 'stop', hidden: t.slug === 'system', onClick: toggle },
          { label: 'Limits', icon: 'gear', onClick: x => setLimits(x) },
        ]}
        empty={{ title: 'No tenants' }} />
      {creating && <CreateTenant onClose={() => setCreating(false)} onDone={() => { setCreating(false); toast.success('Tenant created.'); reload() }} />}
      {limits && <TenantLimits tenant={limits} onClose={() => setLimits(null)} />}
    </>
  )
}

interface Quota { intakePerMinute?: number | null; deliveriesPerMinute?: number | null; storedBytes?: number | null }
/** Per-tenant limits: messages received and deliveries per minute, and stored data. Empty = no limit. */
function TenantLimits({ tenant, onClose }: { tenant: Tenant; onClose: () => void }) {
  const q = useAsync(() => api<Quota>(`/api/tenants/${tenant.id}/quota`), [tenant.id])
  const [f, setF] = useState<{ intake: string; deliveries: string; gb: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { if (q.data && !f) setF({ intake: q.data.intakePerMinute?.toString() ?? '', deliveries: q.data.deliveriesPerMinute?.toString() ?? '', gb: q.data.storedBytes ? String(q.data.storedBytes / 1e9) : '' }) }, [q.data, f])
  async function save(e: FormEvent) {
    e.preventDefault(); setError(null)
    if (!f) return
    const n = (v: string) => (v.trim() === '' ? null : Number(v))
    try {
      await api(`/api/tenants/${tenant.id}/quota`, { method: 'PUT', body: { intakePerMinute: n(f.intake), deliveriesPerMinute: n(f.deliveries), storedBytes: f.gb.trim() === '' ? null : Math.round(Number(f.gb) * 1e9) } })
      toast.success('Limits saved. Every server uses them within 30 seconds.'); onClose()
    } catch (err) { setError((err as Error).message) }
  }
  return (
    <Modal title={`Limits for ${tenant.name}`} onClose={onClose}>
      {!f ? <ErrorText error={q.error} /> : <form className="stack" onSubmit={save} data-testid="tenant-limits">
        <p className="small muted">Empty = no limit. Over the intake limit, HTTP, SOAP, FHIR and AS2 senders get "429 Too many requests" and other sources are slowed down. Each limit that is hit is in the audit log.</p>
        <Field label="Messages received per minute"><input type="number" min={0} value={f.intake} onChange={e => setF({ ...f, intake: e.target.value })} placeholder="no limit" /></Field>
        <Field label="Deliveries per minute"><input type="number" min={0} value={f.deliveries} onChange={e => setF({ ...f, deliveries: e.target.value })} placeholder="no limit" /></Field>
        <Field label="Stored message data (GB)" help="When reached, new messages are refused (HTTP 507) or held back until old ones are pruned."><input type="number" min={0} step="0.1" value={f.gb} onChange={e => setF({ ...f, gb: e.target.value })} placeholder="no limit" /></Field>
        <ErrorText error={error} />
        <button className="primary">Save</button>
      </form>}
    </Modal>
  )
}

function CreateTenant({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ name: '', slug: '', adminEmail: '', adminPassword: '' })
  const [error, setError] = useState<string | null>(null)
  async function submit(e: FormEvent) {
    e.preventDefault(); setError(null)
    try { await api('/api/tenants', { body: f }); onDone() } catch (err) { setError((err as Error).message) }
  }
  return (
    <Modal title="New tenant" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <Field label="Company name *"><input required value={f.name} onChange={e => setF({ ...f, name: e.target.value, slug: f.slug || e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') })} /></Field>
        <Field label="Short name (slug) *" help="Lower case letters, digits and dashes."><input required value={f.slug} onChange={e => setF({ ...f, slug: e.target.value })} /></Field>
        <Field label="First administrator email *"><input type="email" required value={f.adminEmail} onChange={e => setF({ ...f, adminEmail: e.target.value })} /></Field>
        <Field label="Temporary password *" help="The administrator must change it at first sign-in."><input required value={f.adminPassword} onChange={e => setF({ ...f, adminPassword: e.target.value })} autoComplete="off" /></Field>
        <ErrorText error={error} />
        <button className="primary">Create tenant</button>
      </form>
    </Modal>
  )
}

export function AuditLog() {
  const { data, error, loading, reload } = useAsync(() => api<Audit[]>('/api/audit?limit=500'), [])
  const [filters, setFilters] = useState(true)
  const actions = useMemo(() => [...new Set((data ?? []).map(a => a.action))].sort(), [data])
  const cols = useMemo<ColDef<Audit>[]>(() => [
    dateCol<Audit>({ colId: 'at', headerName: 'When', field: 'at', sort: 'desc' }),
    textCol<Audit>({ colId: 'who', headerName: 'Who', field: 'userEmail' }),
    selectCol<Audit>({ colId: 'action', headerName: 'Action', field: 'action', options: actions }),
    textCol<Audit>({ colId: 'item', headerName: 'Item', valueGetter: p => (p.data ? `${p.data.entityType} ${p.data.entityId.slice(0, 8)}` : '') }),
    plainCol<Audit>({ colId: 'ip', headerName: 'From', field: 'ip', maxWidth: 160 }),
  ], [actions])
  return (
    <>
      <PageHead title="Audit log"><button onClick={reload}><Icon name="refresh" size={15} /> Refresh</button></PageHead>
      <ErrorText error={error} />
      <Tabs active="all" onChange={() => {}} filtersOn={filters} onToggleFilters={() => setFilters(f => !f)} tabs={[{ key: 'all', label: 'Recent activity', count: data?.length ?? null }]} />
      <LpGrid<Audit> columns={cols} rows={data ?? []} rowId={r => String(r.id)} loading={loading} showFilters={filters} storageKey="audit" pageSize={50} defaultDensity="standard"
        empty={{ title: 'Nothing recorded yet' }} />
    </>
  )
}