import { useState, type FormEvent } from 'react'
import { api } from '../api'
import { useAuth } from '../auth'
import { DataGrid, Tabs, type Col } from '../components/DataGrid'
import { Icon } from '../components/Icon'
import { Badge, ErrorText, Field, Modal, PageHead, fmt, useAsync } from '../ui'

interface User { id: string; email: string; displayName: string; role: string; enabled: boolean; lastLoginAt?: string; lockedUntil?: string }
interface Tenant { id: string; name: string; slug: string; enabled: boolean; createdAt: string }
interface Audit { id: number; userEmail: string; action: string; entityType: string; entityId: string; at: string; ip: string }

export function Users() {
  const { me } = useAuth()
  const { data, error, reload, loading } = useAsync(() => api<User[]>('/api/users'), [])
  const [creating, setCreating] = useState(false)
  const [resetFor, setResetFor] = useState<User | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [tab, setTab] = useState('all')
  const [filters, setFilters] = useState(true)
  const roles = me?.role === 'SuperAdmin' ? ['Viewer', 'Editor', 'TenantAdmin', 'SuperAdmin'] : ['Viewer', 'Editor', 'TenantAdmin']
  const all = data ?? []
  const locked = (u: User) => !!u.lockedUntil && new Date(u.lockedUntil) > new Date()
  const rows = tab === 'active' ? all.filter(u => u.enabled && !locked(u)) : tab === 'disabled' ? all.filter(u => !u.enabled) : tab === 'locked' ? all.filter(locked) : all

  async function update(u: User, patch: Partial<User>) {
    setActionError(null)
    try { await api(`/api/users/${u.id}`, { method: 'PUT', body: { displayName: u.displayName, role: u.role, enabled: u.enabled, ...patch } }); reload() }
    catch (e) { setActionError((e as Error).message) }
  }
  const cols: Col<User>[] = [
    { key: 'name', header: 'Name', filter: 'text', sort: r => r.displayName, text: r => r.displayName, render: r => <strong>{r.displayName}</strong> },
    { key: 'email', header: 'Email', filter: 'text', sort: r => r.email, text: r => r.email, render: r => r.email },
    { key: 'role', header: 'Role', filter: { options: roles }, sort: r => r.role, text: r => r.role, render: r => (
      <select value={r.role} disabled={r.id === me?.id} onClick={e => e.stopPropagation()} onChange={e => update(r, { role: e.target.value })}>{roles.map(x => <option key={x}>{x}</option>)}</select>) },
    { key: 'status', header: 'Status', sort: r => (locked(r) ? 'locked' : r.enabled ? 'active' : 'disabled'), render: r => (locked(r) ? <Badge status="LOCKED" /> : <Badge status={r.enabled ? 'ACTIVE' : 'DISABLED'} />) },
    { key: 'last', header: 'Last sign-in', sort: r => r.lastLoginAt ?? '', render: r => <span className="small">{fmt(r.lastLoginAt)}</span> },
    { key: 'actions', header: '', width: 230, render: r => (
      <span className="row" onClick={e => e.stopPropagation()}>
        {r.id !== me?.id && <button onClick={() => update(r, { enabled: !r.enabled })}>{r.enabled ? 'Disable' : 'Enable'}</button>}
        <button onClick={() => setResetFor(r)}>Reset password</button>
      </span>) },
  ]
  return (
    <>
      <PageHead title="Users"><button className="primary" onClick={() => setCreating(true)}><Icon name="plus" size={16} /> Add user</button></PageHead>
      <ErrorText error={error ?? actionError} />
      <Tabs active={tab} onChange={setTab} filtersOn={filters} onToggleFilters={() => setFilters(f => !f)}
        tabs={[{ key: 'all', label: 'All Users', count: all.length }, { key: 'active', label: 'Active', count: all.filter(u => u.enabled && !locked(u)).length },
          { key: 'locked', label: 'Locked', count: all.filter(locked).length }, { key: 'disabled', label: 'Disabled', count: all.filter(u => !u.enabled).length }]} />
      <DataGrid columns={cols} rows={rows} rowKey={r => r.id} showFilters={filters} loading={loading} empty="No users." storageKey="users" />
      {creating && <CreateUser roles={roles} onClose={() => setCreating(false)} onDone={() => { setCreating(false); reload() }} />}
      {resetFor && <ResetPassword user={resetFor} onClose={() => setResetFor(null)} />}
    </>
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
  const [done, setDone] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault(); setError(null)
    try { await api(`/api/users/${user.id}/reset-password`, { body: { password } }); setDone(true) } catch (err) { setError((err as Error).message) }
  }
  return (
    <Modal title={`Reset password: ${user.email}`} onClose={onClose}>
      {done ? <p>Done. {user.email} must choose a new password at the next sign-in.</p> : (
        <form className="stack" onSubmit={submit}>
          <Field label="Temporary password"><input required value={password} onChange={e => setPassword(e.target.value)} autoComplete="off" /></Field>
          <ErrorText error={error} />
          <button className="primary">Reset</button>
        </form>
      )}
    </Modal>
  )
}

export function Tenants() {
  const { setTenantOverride, tenantOverride } = useAuth()
  const { data, error, reload, loading } = useAsync(() => api<Tenant[]>('/api/tenants'), [])
  const [creating, setCreating] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [filters, setFilters] = useState(true)

  async function toggle(t: Tenant) {
    setActionError(null)
    try { await api(`/api/tenants/${t.id}/enabled`, { method: 'PUT', body: { enabled: !t.enabled } }); reload() } catch (e) { setActionError((e as Error).message) }
  }
  const cols: Col<Tenant>[] = [
    { key: 'name', header: 'Company', filter: 'text', sort: r => r.name, text: r => r.name, render: r => <strong>{r.name}</strong> },
    { key: 'slug', header: 'Short name', filter: 'text', sort: r => r.slug, text: r => r.slug, render: r => r.slug },
    { key: 'status', header: 'Status', sort: r => (r.enabled ? 'active' : 'disabled'), render: r => <Badge status={r.enabled ? 'ACTIVE' : 'DISABLED'} /> },
    { key: 'created', header: 'Created', sort: r => r.createdAt, render: r => <span className="small">{fmt(r.createdAt)}</span> },
    { key: 'actions', header: '', width: 260, render: r => (
      <span className="row">
        <button className={tenantOverride === r.id ? 'primary' : ''} onClick={() => setTenantOverride(tenantOverride === r.id ? null : r.id)}>{tenantOverride === r.id ? 'Working in this tenant' : 'Work in'}</button>
        {r.slug !== 'system' && <button onClick={() => toggle(r)}>{r.enabled ? 'Disable' : 'Enable'}</button>}
      </span>) },
  ]
  return (
    <>
      <PageHead title="Tenants"><button className="primary" onClick={() => setCreating(true)}><Icon name="plus" size={16} /> New tenant</button></PageHead>
      <ErrorText error={error ?? actionError} />
      <Tabs active="all" onChange={() => {}} filtersOn={filters} onToggleFilters={() => setFilters(f => !f)} tabs={[{ key: 'all', label: 'All Tenants', count: data?.length ?? null }]} />
      <DataGrid columns={cols} rows={data ?? []} rowKey={r => r.id} showFilters={filters} loading={loading} empty="No tenants." storageKey="tenants" />
      {creating && <CreateTenant onClose={() => setCreating(false)} onDone={() => { setCreating(false); reload() }} />}
    </>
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
  const actions = [...new Set((data ?? []).map(a => a.action))].sort()
  const cols: Col<Audit>[] = [
    { key: 'at', header: 'When', width: 190, sort: r => r.at, render: r => <span className="small">{fmt(r.at)}</span> },
    { key: 'who', header: 'Who', filter: 'text', sort: r => r.userEmail, text: r => r.userEmail, render: r => r.userEmail },
    { key: 'action', header: 'Action', filter: { options: actions }, sort: r => r.action, text: r => r.action, render: r => r.action },
    { key: 'item', header: 'Item', filter: 'text', sort: r => r.entityType, text: r => `${r.entityType} ${r.entityId}`, render: r => <span className="small">{r.entityType} {r.entityId.slice(0, 8)}</span> },
    { key: 'ip', header: 'From', sort: r => r.ip, render: r => <span className="small">{r.ip}</span> },
  ]
  return (
    <>
      <PageHead title="Audit log"><button onClick={reload}><Icon name="refresh" size={15} /> Refresh</button></PageHead>
      <ErrorText error={error} />
      <Tabs active="all" onChange={() => {}} filtersOn={filters} onToggleFilters={() => setFilters(f => !f)} tabs={[{ key: 'all', label: 'Recent activity', count: data?.length ?? null }]} />
      <DataGrid columns={cols} rows={data ?? []} rowKey={r => String(r.id)} showFilters={filters} loading={loading} empty="Nothing recorded yet." defaultSize={50} storageKey="audit" />
    </>
  )
}
