import { useState, type FormEvent } from 'react'
import { api } from '../api'
import { useAuth } from '../auth'
import { Badge, ErrorText, Field, Modal, fmt, useAsync } from '../ui'

interface User { id: string; email: string; displayName: string; role: string; enabled: boolean; lastLoginAt?: string; lockedUntil?: string }
interface Tenant { id: string; name: string; slug: string; enabled: boolean; createdAt: string }
interface Audit { id: number; userEmail: string; action: string; entityType: string; entityId: string; at: string; ip: string }

export function Users() {
  const { me } = useAuth()
  const { data, error, reload } = useAsync(() => api<User[]>('/api/users'), [])
  const [creating, setCreating] = useState(false)
  const [resetFor, setResetFor] = useState<User | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const roles = me?.role === 'SuperAdmin' ? ['Viewer', 'Editor', 'TenantAdmin', 'SuperAdmin'] : ['Viewer', 'Editor', 'TenantAdmin']

  async function update(u: User, patch: Partial<User>) {
    setActionError(null)
    try { await api(`/api/users/${u.id}`, { method: 'PUT', body: { displayName: u.displayName, role: u.role, enabled: u.enabled, ...patch } }); reload() }
    catch (e) { setActionError((e as Error).message) }
  }

  return (
    <>
      <div className="row between"><h2>Users</h2><button className="primary" onClick={() => setCreating(true)}>Add user</button></div>
      <ErrorText error={error ?? actionError} />
      <table>
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Last sign-in</th><th></th></tr></thead>
        <tbody>
          {data?.map(u => (
            <tr key={u.id}>
              <td>{u.displayName}</td><td>{u.email}</td>
              <td><select value={u.role} disabled={u.id === me?.id} onChange={e => update(u, { role: e.target.value })}>{roles.map(r => <option key={r}>{r}</option>)}</select></td>
              <td>{u.lockedUntil && new Date(u.lockedUntil) > new Date() ? <Badge status="LOCKED" /> : <Badge status={u.enabled ? 'DEPLOYED' : 'DISABLED'} />}</td>
              <td className="small">{fmt(u.lastLoginAt)}</td>
              <td className="actions">
                {u.id !== me?.id && <button onClick={() => update(u, { enabled: !u.enabled })}>{u.enabled ? 'Disable' : 'Enable'}</button>}
                <button onClick={() => setResetFor(u)}>Reset password</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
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
        <Field label="Role" help="Viewer: read only. Editor: can build and run channels. TenantAdmin: also manages users."><select value={f.role} onChange={e => setF({ ...f, role: e.target.value })}>{roles.map(r => <option key={r}>{r}</option>)}</select></Field>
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
  const { data, error, reload } = useAsync(() => api<Tenant[]>('/api/tenants'), [])
  const [creating, setCreating] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  async function toggle(t: Tenant) {
    setActionError(null)
    try { await api(`/api/tenants/${t.id}/enabled`, { method: 'PUT', body: { enabled: !t.enabled } }); reload() } catch (e) { setActionError((e as Error).message) }
  }

  return (
    <>
      <div className="row between"><h2>Tenants</h2><button className="primary" onClick={() => setCreating(true)}>New tenant</button></div>
      <p className="muted">Each tenant has its own users, channels, messages and files. Use "Work in" to manage another tenant's data as platform admin.</p>
      <ErrorText error={error ?? actionError} />
      <table>
        <thead><tr><th>Name</th><th>Slug</th><th>Status</th><th>Created</th><th></th></tr></thead>
        <tbody>
          {data?.map(t => (
            <tr key={t.id}>
              <td>{t.name}</td><td>{t.slug}</td><td><Badge status={t.enabled ? 'DEPLOYED' : 'DISABLED'} /></td><td className="small">{fmt(t.createdAt)}</td>
              <td className="actions">
                <button className={tenantOverride === t.id ? 'primary' : ''} onClick={() => setTenantOverride(tenantOverride === t.id ? null : t.id)}>{tenantOverride === t.id ? 'Working in this tenant' : 'Work in'}</button>
                {t.slug !== 'system' && <button onClick={() => toggle(t)}>{t.enabled ? 'Disable' : 'Enable'}</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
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
  const { data, error } = useAsync(() => api<Audit[]>('/api/audit?limit=200'), [])
  return (
    <>
      <h2>Audit log</h2>
      <p className="muted">Every sign-in, configuration change and message view is recorded here and cannot be edited.</p>
      <ErrorText error={error} />
      <table>
        <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Item</th><th>From</th></tr></thead>
        <tbody>
          {data?.map(a => <tr key={a.id}><td className="small">{fmt(a.at)}</td><td>{a.userEmail}</td><td>{a.action}</td><td className="small">{a.entityType} {a.entityId.slice(0, 8)}</td><td className="small">{a.ip}</td></tr>)}
        </tbody>
      </table>
    </>
  )
}
