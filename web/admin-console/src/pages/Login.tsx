import { useEffect, useState, type FormEvent } from 'react'
import { ApiError, api, getPublicSettings, session, type PublicSettings } from '../api'
import { useAuth } from '../auth'
import { ErrorText, Field } from '../ui'
import { getAssertion, webauthnSupported } from '../webauthn'

export function Login() {
  const { login } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sso, setSso] = useState<{ enabled: boolean; label: string } | null>(null)
  const [pub, setPub] = useState<PublicSettings | null>(null)
  const [agreed, setAgreed] = useState(false)
  useEffect(() => {
    getPublicSettings().then(setPub)
    api<{ enabled: boolean; label: string }>('/api/auth/sso/config').then(setSso).catch(() => setSso(null))
    const e = new URLSearchParams(location.search).get('sso_error')
    if (e) { setError(e); history.replaceState(null, '', location.pathname) }
  }, [])

  const [needCode, setNeedCode] = useState(false)
  const [code, setCode] = useState('')
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(null)
    try { await login(email, password, needCode ? code : undefined) }
    catch (err) {
      // two-step sign-in: the password was right, ask for the authenticator code
      if (err instanceof ApiError && err.code === 'mfa_required') { if (needCode) setError(err.message); setNeedCode(true); setCode('') }
      // or the passkey / security key
      else if (err instanceof ApiError && err.code === 'webauthn_required') await withKey()
      else setError((err as Error).message)
    } finally { setBusy(false) }
  }
  async function withKey() {
    try {
      if (!webauthnSupported()) throw new Error('This browser cannot use passkeys or security keys.')
      const r = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })
      const d = await r.json()
      if (!d.options) throw new Error(d.error ?? 'Sign-in failed.')
      await login(email, password, undefined, await getAssertion(d.options))
    } catch (e) { setError((e as Error).message) }
  }
  async function passkeyOnly() {
    setBusy(true); setError(null)
    try {
      const o = await api<{ key: string; options: Record<string, unknown> }>('/api/auth/passkey/options', { body: {} })
      const r = await api<{ token: string }>('/api/auth/passkey', { body: { key: o.key, assertion: await getAssertion(o.options) } })
      session.token = r.token
      location.assign('/')
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="login-wrap">
      <form className="card login" onSubmit={submit}>
        <div className="brand big">NexBridge</div>
        {pub?.environmentName && <span className="env-chip" style={{ background: pub.environmentColor }}>{pub.environmentName}</span>}
        <p className="muted">Integration platform</p>
        <Field label="Email"><input type="email" autoFocus required value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" /></Field>
        <Field label="Password"><input type="password" required value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" readOnly={needCode} /></Field>
        {needCode && <Field label="Code from your authenticator app" help="Six digits. A new code appears every 30 seconds.">
          <input value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" autoFocus aria-label="Authenticator code" required pattern="\d{6}" />
        </Field>}
        {pub?.loginNotice && <div className="login-notice" data-testid="login-notice">{pub.loginNotice}</div>}
        {pub?.requireConsent && <label className="check"><input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} /> I have read and agree</label>}
        <ErrorText error={error} />
        <button className="primary" disabled={busy || (!!pub?.requireConsent && !agreed)}>{busy ? 'Signing in…' : 'Sign in'}</button>
        {sso?.enabled && <a className="btn" href="/api/auth/sso/start" style={{ justifyContent: 'center' }}>{sso.label}</a>}
        {webauthnSupported() && <button type="button" onClick={passkeyOnly} disabled={busy}>Sign in with a passkey</button>}
      </form>
    </div>
  )
}

export function ChangePassword() {
  const { logout } = useAuth()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (next !== confirm) { setError('The new passwords do not match.'); return }
    setBusy(true); setError(null)
    try {
      await api('/api/auth/change-password', { body: { currentPassword: current, newPassword: next } })
      session.token = null
      logout()
    } catch (err) { setError((err as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="login-wrap">
      <form className="card login" onSubmit={submit}>
        <h2>Choose a new password</h2>
        <p className="muted">Your password was set by an administrator. Pick your own to continue. Use at least 12 characters with upper case, lower case, a digit and a symbol.</p>
        <Field label="Current password"><input type="password" required value={current} onChange={e => setCurrent(e.target.value)} autoComplete="current-password" /></Field>
        <Field label="New password"><input type="password" required value={next} onChange={e => setNext(e.target.value)} autoComplete="new-password" /></Field>
        <Field label="Repeat new password"><input type="password" required value={confirm} onChange={e => setConfirm(e.target.value)} autoComplete="new-password" /></Field>
        <ErrorText error={error} />
        <div className="row">
          <button className="primary" disabled={busy}>Change password</button>
          <button type="button" onClick={logout}>Cancel</button>
        </div>
      </form>
    </div>
  )
}
