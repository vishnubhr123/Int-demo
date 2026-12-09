import { useEffect, useState } from 'react'
import { api, type Script } from '../api'
import { useAuth } from '../auth'
import { Tabs } from '../components/Tabs'
import { toast } from '../components/Toast'
import { ErrorText, Field, PageHead } from '../ui'

interface Server {
  environmentName: string; environmentColor: string; autoLogoutMinutes: number; loginNotice: string; requireConsent: boolean
  smtpHost: string; smtpPort: number; smtpSecurity: string; smtpUser: string; smtpPassword: string; smtpFrom: string; smtpTimeoutSeconds: number
  serverName?: string; consoleUrl?: string
}
interface TenantSettings { globalDeploy?: Script | null; globalUndeploy?: Script | null; globalPreprocessor?: Script | null; globalPostprocessor?: Script | null }

function ServerTab() {
  const [s, setS] = useState<Server | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [to, setTo] = useState('')
  useEffect(() => { api<Server>('/api/settings/server').then(setS).catch(e => setError(e.message)) }, [])
  if (!s) return <ErrorText error={error} />
  const set = (p: Partial<Server>) => setS({ ...s, ...p })
  async function save() {
    setError(null)
    try { await api('/api/settings/server', { method: 'PUT', body: s }); toast.success('Saved. Everyone sees the change at their next page load.') } catch (e) { setError((e as Error).message) }
  }
  async function test() {
    try { await api('/api/settings/server/test-email', { body: { to } }); toast.success('Test e-mail sent.') } catch (e) { toast.error((e as Error).message) }
  }
  return (
    <div className="stack" data-testid="server-settings">
      <div className="card stack">
        <h3>Environment</h3>
        <div className="grid2">
          <Field label="Environment name" help="Shown in a coloured bar at the top of every page, for example Production or Test."><input value={s.environmentName} maxLength={40} onChange={e => set({ environmentName: e.target.value })} /></Field>
          <Field label="Bar colour"><span className="row"><input type="color" value={s.environmentColor} onChange={e => set({ environmentColor: e.target.value })} style={{ width: 60, padding: 2 }} /><code>{s.environmentColor}</code></span></Field>
        </div>
        <div className="grid2">
          <Field label="Server name in e-mails" help="Used in error e-mails as ${serverName}, for example NexBridge Prod. Empty = NexBridge plus the environment name."><input value={s.serverName ?? ''} maxLength={80} onChange={e => set({ serverName: e.target.value })} placeholder="NexBridge Prod" /></Field>
          <Field label="Console address" help="Error e-mails link to the failed message here, for example https://nexbridge.example.com. Empty = no link."><input value={s.consoleUrl ?? ''} onChange={e => set({ consoleUrl: e.target.value })} placeholder="https://nexbridge.example.com" /></Field>
        </div>
        <Field label="Sign people out after this many idle minutes" help="0 keeps them signed in until the session ends."><input type="number" min={0} max={1440} value={s.autoLogoutMinutes} onChange={e => set({ autoLogoutMinutes: Number(e.target.value) })} style={{ maxWidth: 160 }} /></Field>
      </div>
      <div className="card stack">
        <h3>Login notice</h3>
        <Field label="Text shown on the sign-in page" help="For example a warning that the system holds patient data and use is monitored."><textarea rows={4} value={s.loginNotice} onChange={e => set({ loginNotice: e.target.value })} /></Field>
        <label className="check"><input type="checkbox" checked={s.requireConsent} onChange={e => set({ requireConsent: e.target.checked })} /> People must tick “I agree” before they can sign in</label>
      </div>
      <div className="card stack">
        <h3>Mail server</h3>
        <p className="muted small">Used for alert and error e-mails, and by Email destinations that leave the SMTP server empty. When empty, the Alerts:Smtp* settings from the server configuration are used.</p>
        <div className="grid2">
          <Field label="SMTP host"><input value={s.smtpHost} onChange={e => set({ smtpHost: e.target.value })} placeholder="email-smtp.us-east-1.amazonaws.com" /></Field>
          <Field label="Port"><input type="number" value={s.smtpPort} onChange={e => set({ smtpPort: Number(e.target.value) })} /></Field>
          <Field label="Secure connection"><select value={s.smtpSecurity} onChange={e => set({ smtpSecurity: e.target.value })}><option value="none">None</option><option value="starttls">STARTTLS</option><option value="ssl">SSL</option></select></Field>
          <Field label="Send timeout (seconds)"><input type="number" value={s.smtpTimeoutSeconds} onChange={e => set({ smtpTimeoutSeconds: Number(e.target.value) })} /></Field>
          <Field label="User name"><input value={s.smtpUser} onChange={e => set({ smtpUser: e.target.value })} autoComplete="off" /></Field>
          <Field label="Password"><input type="password" value={s.smtpPassword} onChange={e => set({ smtpPassword: e.target.value })} autoComplete="new-password" /></Field>
          <Field label="From address"><input value={s.smtpFrom} onChange={e => set({ smtpFrom: e.target.value })} placeholder="notifications@example.com" /></Field>
        </div>
        <div className="row"><input value={to} onChange={e => setTo(e.target.value)} placeholder="Send a test to…" style={{ maxWidth: 280 }} /><button disabled={!to} onClick={test}>Send test e-mail</button></div>
        <p className="muted small">Save first; the test uses the saved settings.</p>
      </div>
      <ErrorText error={error} />
      <div><button className="primary" onClick={save}>Save settings</button></div>
    </div>
  )
}

function ScriptBox({ title, help, value, onChange }: { title: string; help: string; value?: Script | null; onChange: (s: Script | null) => void }) {
  const s = value ?? { language: 'mirth', code: '', enabled: true, inType: 'raw' }
  return (
    <div className="card stack">
      <div className="row between"><div><strong>{title}</strong><div className="small muted">{help}</div></div>
        <select value={s.language} onChange={e => onChange({ ...s, language: e.target.value })} aria-label="Language" style={{ width: 'auto' }}>
          <option value="mirth">Mirth-style JavaScript</option><option value="javascript">JavaScript</option>
        </select></div>
      <textarea className="code" rows={6} spellCheck={false} value={s.code} placeholder="Leave empty for none" onChange={e => onChange(e.target.value.trim() ? { ...s, code: e.target.value } : null)} />
      {s.code && <label className="check"><input type="checkbox" checked={s.enabled} onChange={e => onChange({ ...s, enabled: e.target.checked })} /> Switched on</label>}
    </div>
  )
}

function GlobalScriptsTab() {
  const [s, setS] = useState<TenantSettings | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { api<TenantSettings>('/api/settings/tenant').then(setS).catch(e => setError(e.message)) }, [])
  if (!s) return <ErrorText error={error} />
  async function save() {
    setError(null)
    try { const r = await api<{ note: string }>('/api/settings/tenant', { method: 'PUT', body: s }); toast.success(r.note) } catch (e) { setError((e as Error).message) }
  }
  return (
    <div className="stack" data-testid="global-scripts">
      <p className="muted">These run for every channel of this tenant, around each channel's own scripts (Mirth “Edit Global Scripts”).</p>
      <ScriptBox title="Deploy" help="Runs when any channel starts, before the channel's own deploy script." value={s.globalDeploy} onChange={v => setS({ ...s, globalDeploy: v })} />
      <ScriptBox title="Undeploy" help="Runs when any channel stops, after the channel's own undeploy script." value={s.globalUndeploy} onChange={v => setS({ ...s, globalUndeploy: v })} />
      <ScriptBox title="Preprocessor" help="Runs on every message first. Return the message, changed or not." value={s.globalPreprocessor} onChange={v => setS({ ...s, globalPreprocessor: v })} />
      <ScriptBox title="Postprocessor" help="Runs after every message, after the channel's own postprocessor." value={s.globalPostprocessor} onChange={v => setS({ ...s, globalPostprocessor: v })} />
      <ErrorText error={error} />
      <div><button className="primary" onClick={save}>Save global scripts</button></div>
    </div>
  )
}

export function Settings() {
  const { can } = useAuth()
  const [tab, setTab] = useState(can('Super') ? 'server' : 'scripts')
  return (
    <>
      <PageHead title="Settings" />
      <Tabs active={tab} onChange={setTab} tabs={[...(can('Super') ? [{ key: 'server', label: 'Server' }] : []), { key: 'scripts', label: 'Global scripts' }]} />
      <div style={{ marginTop: 12 }}>{tab === 'server' && can('Super') ? <ServerTab /> : <GlobalScriptsTab />}</div>
    </>
  )
}
