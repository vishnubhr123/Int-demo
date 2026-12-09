import { useState, type FormEvent } from 'react'
import { api } from '../api'
import { useAuth } from '../auth'
import { toast } from '../components/Toast'
import { ErrorText, Field, Modal, PageHead, fmt, useAsync } from '../ui'

interface Token { id: string; name: string; prefix: string; scopes: string[]; ipRanges: string[]; expiresAt: string; createdAt: string; lastUsedAt?: string | null; lastUsedIp?: string | null; owner?: string | null; state: 'active' | 'expired' | 'revoked' }
interface Scope { scope: string; text: string }

/** Scoped API tokens for scripts, the nbx CLI and release promotion. The token is shown once; afterwards only its prefix. */
export function ApiTokens() {
  const { can } = useAuth()
  const [all, setAll] = useState(false)
  const list = useAsync(() => api<Token[]>(`/api/tokens${all ? '?all=true' : ''}`), [all])
  const [creating, setCreating] = useState(false)
  const [shown, setShown] = useState<string | null>(null)
  async function revoke(t: Token) {
    if (!confirm(`Revoke the token "${t.name}"? Scripts that use it stop working at once.`)) return
    try { await api(`/api/tokens/${t.id}`, { method: 'DELETE' }); toast.success('Token revoked.'); list.reload() } catch (e) { toast.error((e as Error).message) }
  }
  return (
    <>
      <PageHead title="API tokens"><button className="primary" onClick={() => setCreating(true)}>New token</button></PageHead>
      <p className="muted small">A token acts as you, with no more rights than your role, and only for the scopes you choose. NexBridge keeps only a hash: copy the token when it is shown.</p>
      {can('Admin') && <label className="row small"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> Show tokens of all users</label>}
      <ErrorText error={list.error} />
      <div className="table-scroll" data-testid="api-tokens">
        <table className="dense">
          <thead><tr><th>Name</th><th>Token</th><th>Scopes</th><th>Allowed from</th><th>Last used</th><th>Expires</th><th>State</th>{all && <th>Owner</th>}<th></th></tr></thead>
          <tbody>{(list.data ?? []).map(t => <tr key={t.id}>
            <td>{t.name}</td><td className="mono small">{t.prefix}_…</td>
            <td className="small">{t.scopes.join(', ')}</td>
            <td className="small mono">{t.ipRanges.length ? t.ipRanges.join(', ') : 'anywhere'}</td>
            <td className="small">{t.lastUsedAt ? `${fmt(t.lastUsedAt)}${t.lastUsedIp ? ' from ' + t.lastUsedIp : ''}` : 'never'}</td>
            <td className="small">{fmt(t.expiresAt)}</td>
            <td><span className={`pill sm ${t.state === 'active' ? 'good' : 'warn'}`}>{t.state}</span></td>
            {all && <td className="small">{t.owner}</td>}
            <td>{t.state === 'active' && <button className="sm danger" onClick={() => revoke(t)}>Revoke</button>}</td>
          </tr>)}
            {list.data && list.data.length === 0 && <tr><td colSpan={all ? 9 : 8} className="mb-empty">No API tokens yet.</td></tr>}</tbody>
        </table>
      </div>
      {creating && <NewToken onClose={() => setCreating(false)} onDone={tok => { setCreating(false); setShown(tok); list.reload() }} />}
      {shown && (
        <Modal title="Copy your token now" onClose={() => setShown(null)}>
          <div className="stack">
            <p>This is the only time the token is shown.</p>
            <input readOnly className="mono" value={shown} aria-label="New API token" onFocus={e => e.currentTarget.select()} data-testid="new-token" />
            <div className="row">
              <button className="primary" onClick={() => { void navigator.clipboard?.writeText(shown); toast.success('Copied.') }}>Copy</button>
              <button onClick={() => setShown(null)}>Done</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}

function NewToken({ onClose, onDone }: { onClose: () => void; onDone: (token: string) => void }) {
  const scopes = useAsync(() => api<Scope[]>('/api/tokens/scopes'), [])
  const [name, setName] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [days, setDays] = useState('90')
  const [ranges, setRanges] = useState('')
  const [error, setError] = useState<string | null>(null)
  async function save(e: FormEvent) {
    e.preventDefault(); setError(null)
    try {
      const r = await api<{ token: string }>('/api/tokens', { body: { name, scopes: picked, expiresInDays: Number(days), ipRanges: ranges.split(/[,\s]+/).filter(Boolean) } })
      onDone(r.token)
    } catch (err) { setError((err as Error).message) }
  }
  return (
    <Modal title="New API token" onClose={onClose} wide>
      <form className="stack" onSubmit={save} data-testid="token-form">
        <Field label="Name *" help="What uses it, for example 'nightly export' or 'CI deploy'."><input required value={name} onChange={e => setName(e.target.value)} /></Field>
        <Field label="Scopes *">
          <div className="stack">{scopes.data?.map(s => (
            <label key={s.scope} className="row small"><input type="checkbox" checked={picked.includes(s.scope)} onChange={e => setPicked(e.target.checked ? [...picked, s.scope] : picked.filter(x => x !== s.scope))} />
              <span className="mono">{s.scope}</span> <span className="muted">{s.text}</span></label>
          ))}</div>
        </Field>
        <div className="grid2">
          <Field label="Expires after (days)" help="At most 365."><input type="number" min={1} max={365} value={days} onChange={e => setDays(e.target.value)} /></Field>
          <Field label="Allowed from" help="Optional IP addresses or ranges such as 10.0.0.0/8, comma separated. Empty = anywhere."><input value={ranges} onChange={e => setRanges(e.target.value)} /></Field>
        </div>
        <ErrorText error={error} />
        <button className="primary" disabled={picked.length === 0}>Create token</button>
      </form>
    </Modal>
  )
}
