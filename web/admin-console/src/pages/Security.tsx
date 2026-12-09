import { useState } from 'react'
import { api } from '../api'
import { useAuth } from '../auth'
import { toast } from '../components/Toast'
import { ErrorText, Field, Modal, PageHead, fmt, useAsync } from '../ui'
import { createCredential, webauthnSupported } from '../webauthn'

interface Settings { maskPhi: boolean; requirePhishingResistantMfa: boolean; allowPasswordless: boolean }
interface Key { id: string; name: string; createdAt: string; lastUsedAt?: string | null }
interface Hold { id: string; name: string; reason: string; channelId?: string | null; fromAt?: string | null; toAt?: string | null; query?: string | null; createdBy: string; createdAt: string; releasedBy?: string | null; releasedAt?: string | null; releaseReason?: string | null; messages: number }
interface Grant { id: string; userEmail: string; reason: string; fromRole: string; role: string; grantedAt: string; expiresAt: string; endedAt?: string | null; endedBy?: string | null; actions: number; active: boolean }
const err = (e: unknown) => toast.error((e as Error).message)

/** Security: passkeys, PHI masking, passkey-only policy, legal holds and break-glass access. */
export function Security() {
  const { can } = useAuth()
  return (
    <>
      <PageHead title="Security" />
      <div className="stack">
        <MyKeys />
        {can('Admin') && <Policies />}
        {can('Admin') && <LegalHolds />}
        <BreakGlass isAdmin={can('Admin')} />
      </div>
    </>
  )
}

function MyKeys() {
  const keys = useAsync(() => api<Key[]>('/api/auth/webauthn'), [])
  const [name, setName] = useState('')
  async function add() {
    try {
      const options = await api<Record<string, unknown>>('/api/auth/webauthn/register/options', { body: {} })
      await api('/api/auth/webauthn/register', { body: { name: name || 'Passkey', credential: await createCredential(options) } })
      toast.success('Passkey added.'); setName(''); keys.reload()
    } catch (e) { err(e) }
  }
  return (
    <div className="card stack" data-testid="my-keys">
      <strong>My passkeys and security keys</strong>
      <p className="small muted">Sign-in asks for one of them after your password (or instead of it, when your company allows that). They cannot be phished like codes.</p>
      <div className="table-scroll"><table className="dense"><thead><tr><th>Name</th><th>Added</th><th>Last used</th><th></th></tr></thead>
        <tbody>{(keys.data ?? []).map(k => <tr key={k.id}><td>{k.name}</td><td className="small">{fmt(k.createdAt)}</td><td className="small">{k.lastUsedAt ? fmt(k.lastUsedAt) : 'never'}</td>
          <td><button className="sm danger" onClick={async () => { if (confirm(`Remove ${k.name}?`)) { try { await api(`/api/auth/webauthn/${k.id}`, { method: 'DELETE' }); keys.reload() } catch (e) { err(e) } } }}>Remove</button></td></tr>)}
          {keys.data?.length === 0 && <tr><td colSpan={4} className="mb-empty">None yet.</td></tr>}</tbody></table></div>
      {webauthnSupported() ? <div className="row"><input placeholder="Name, for example YubiKey or laptop" value={name} onChange={e => setName(e.target.value)} aria-label="Passkey name" /><button onClick={add}>Add a passkey</button></div>
        : <div className="small muted">This browser cannot create passkeys.</div>}
    </div>
  )
}

function Policies() {
  const s = useAsync(() => api<Settings>('/api/security/settings'), [])
  async function set(patch: Partial<Settings>) {
    try { await api('/api/security/settings', { method: 'PUT', body: patch }); toast.success('Saved.'); s.reload() } catch (e) { err(e) }
  }
  if (!s.data) return <ErrorText error={s.error} />
  return (
    <div className="card stack" data-testid="security-policies">
      <strong>Company settings</strong>
      <label className="row"><input type="checkbox" checked={s.data.maskPhi} onChange={e => set({ maskPhi: e.target.checked })} /> Mask health information (PHI) for users without the View PHI permission</label>
      <label className="row"><input type="checkbox" checked={s.data.requirePhishingResistantMfa} onChange={e => set({ requirePhishingResistantMfa: e.target.checked })} /> Require a passkey or security key to sign in (authenticator-app codes are refused)</label>
      <label className="row"><input type="checkbox" checked={s.data.allowPasswordless} onChange={e => set({ allowPasswordless: e.target.checked })} /> Allow sign-in with a passkey alone</label>
      <div className="small muted">The View PHI permission, break-glass designation and key reset are set per user (API: PUT /api/users/{'{id}'}/view-phi, /break-glass; DELETE /api/users/{'{id}'}/webauthn).</div>
    </div>
  )
}

function LegalHolds() {
  const holds = useAsync(() => api<Hold[]>('/api/legal-holds'), [])
  const channels = useAsync(() => api<{ id: string; name: string }[]>('/api/channels'), [])
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ name: '', reason: '', channelId: '', from: '', to: '', search: '' })
  const [error, setError] = useState<string | null>(null)
  async function place() {
    setError(null)
    try {
      await api('/api/legal-holds', { body: { name: f.name, reason: f.reason, channelId: f.channelId || null, from: f.from ? new Date(f.from).toISOString() : null, to: f.to ? new Date(f.to).toISOString() : null, search: f.search || null } })
      toast.success('Hold placed.'); setOpen(false); holds.reload()
    } catch (e) { setError((e as Error).message) }
  }
  async function release(h: Hold) {
    const reason = prompt(`Why does the hold "${h.name}" end?`)
    if (!reason) return
    try { await api(`/api/legal-holds/${h.id}/release`, { body: { reason } }); holds.reload() } catch (e) { err(e) }
  }
  return (
    <div className="card stack" data-testid="legal-holds">
      <div className="row between"><strong>Legal holds</strong><button onClick={() => setOpen(true)}>New hold</button></div>
      <p className="small muted">Held messages are never pruned, archive-deleted or removed, whatever the retention settings say.</p>
      <div className="table-scroll"><table className="dense"><thead><tr><th>Hold</th><th>Reason</th><th>Scope</th><th>Messages</th><th>Placed</th><th>Released</th><th></th></tr></thead>
        <tbody>{(holds.data ?? []).map(h => <tr key={h.id}><td>{h.name}</td><td className="small">{h.reason}</td>
          <td className="small">{[h.channelId && (channels.data?.find(c => c.id === h.channelId)?.name ?? 'a channel'), h.fromAt && `from ${fmt(h.fromAt)}`, h.toAt && `to ${fmt(h.toAt)}`, h.query && `search "${h.query}"`].filter(Boolean).join(', ')}</td>
          <td>{h.releasedAt ? '' : h.messages}</td><td className="small">{h.createdBy}<br />{fmt(h.createdAt)}</td>
          <td className="small">{h.releasedAt ? <>{h.releasedBy}<br />{fmt(h.releasedAt)}</> : ''}</td>
          <td>{!h.releasedAt && <button className="sm" onClick={() => release(h)}>Release</button>}</td></tr>)}
          {holds.data?.length === 0 && <tr><td colSpan={7} className="mb-empty">No holds.</td></tr>}</tbody></table></div>
      {open && (
        <Modal title="New legal hold" onClose={() => setOpen(false)}>
          <div className="stack" data-testid="hold-form">
            <Field label="Name *"><input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="Reason *" help="For example the case or request number."><input value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} /></Field>
            <Field label="Channel"><select value={f.channelId} onChange={e => setF({ ...f, channelId: e.target.value })}><option value="">any</option>{channels.data?.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <div className="grid2">
              <Field label="Received from"><input type="datetime-local" value={f.from} onChange={e => setF({ ...f, from: e.target.value })} /></Field>
              <Field label="Received before"><input type="datetime-local" value={f.to} onChange={e => setF({ ...f, to: e.target.value })} /></Field>
            </div>
            <Field label="Search" help="Holds the messages this search finds now (reference, id or content)."><input value={f.search} onChange={e => setF({ ...f, search: e.target.value })} /></Field>
            <ErrorText error={error} />
            <button className="primary" onClick={place}>Place hold</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function BreakGlass({ isAdmin }: { isAdmin: boolean }) {
  const grants = useAsync(() => (isAdmin ? api<Grant[]>('/api/break-glass') : Promise.resolve([])), [isAdmin])
  const [reason, setReason] = useState('')
  const [minutes, setMinutes] = useState('60')
  async function request() {
    try {
      const r = await api<{ token: string }>('/api/break-glass', { body: { reason, minutes: Number(minutes) } })
      localStorage.setItem('nb.token', r.token)
      toast.success('Break-glass access is on. The security group was told.')
      location.assign('/')
    } catch (e) { err(e) }
  }
  return (
    <div className="card stack" data-testid="break-glass">
      <strong>Break-glass access</strong>
      {!isAdmin && <>
        <p className="small muted">In an emergency, designated users get administrator rights for up to 4 hours. The security group is alerted at once and every action is marked in the audit log.</p>
        <div className="grid2">
          <Field label="Reason *"><input value={reason} onChange={e => setReason(e.target.value)} placeholder="Incident number and what you must do" /></Field>
          <Field label="For (minutes)"><input type="number" min={5} max={240} value={minutes} onChange={e => setMinutes(e.target.value)} /></Field>
        </div>
        <div className="row"><button className="danger" disabled={reason.trim().length < 10} onClick={request}>Request break-glass access</button></div>
      </>}
      {isAdmin && (
        <div className="table-scroll"><table className="dense"><thead><tr><th>User</th><th>Reason</th><th>Granted</th><th>Until</th><th>Actions</th><th></th></tr></thead>
          <tbody>{(grants.data ?? []).map(g => <tr key={g.id}><td>{g.userEmail}</td><td className="small">{g.reason}</td><td className="small">{fmt(g.grantedAt)}</td>
            <td className="small">{g.endedAt ? `ended ${fmt(g.endedAt)} by ${g.endedBy}` : fmt(g.expiresAt)}</td><td>{g.actions}</td>
            <td>{g.active && <button className="sm danger" onClick={async () => { try { await api(`/api/break-glass/${g.id}/end`, { body: {} }); grants.reload() } catch (e) { err(e) } }}>End now</button>}</td></tr>)}
            {grants.data?.length === 0 && <tr><td colSpan={6} className="mb-empty">Never used.</td></tr>}</tbody></table></div>
      )}
    </div>
  )
}
