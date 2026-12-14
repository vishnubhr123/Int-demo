import { Suspense, lazy, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { api, getPublicSettings, session, type PublicSettings } from './api'
import { AuthProvider, useAuth } from './auth'
import { Icon } from './components/Icon'
import { ChangePassword, Login } from './pages/Login'
import { ToastContainer, toast } from './components/Toast'
import { ErrorText, Field, Modal, useAsync } from './ui'

const AuditLog = lazy(() => import('./pages/Admin').then(m => ({ default: m.AuditLog })))
const Tenants = lazy(() => import('./pages/Admin').then(m => ({ default: m.Tenants })))
const Users = lazy(() => import('./pages/Admin').then(m => ({ default: m.Users })))
const ChannelEditor = lazy(() => import('./pages/ChannelEditor').then(m => ({ default: m.ChannelEditor })))
const Channels = lazy(() => import('./pages/Channels').then(m => ({ default: m.Channels })))
const CodeLibrary = lazy(() => import('./pages/CodeLibrary').then(m => ({ default: m.CodeLibrary })))
const Dashboard = lazy(() => import('./pages/Dashboard').then(m => ({ default: m.Dashboard })))
const Mappings = lazy(() => import('./pages/Mappings').then(m => ({ default: m.Mappings })))
const MappingStudio = lazy(() => import('./pages/MappingStudio').then(m => ({ default: m.MappingStudio })))
const Messages = lazy(() => import('./pages/Messages').then(m => ({ default: m.Messages })))
const Guides = lazy(() => import('./pages/Guides').then(m => ({ default: m.Guides })))
const Transactions = lazy(() => import('./pages/Transactions').then(m => ({ default: m.Transactions })))
const Environments = lazy(() => import('./pages/Environments').then(m => ({ default: m.Environments })))
const Security = lazy(() => import('./pages/Security').then(m => ({ default: m.Security })))
const ApiTokens = lazy(() => import('./pages/ApiTokens').then(m => ({ default: m.ApiTokens })))
const PortalPartners = lazy(() => import('./pages/PortalPartners').then(m => ({ default: m.PortalPartners })))
const PartnerPortal = lazy(() => import('./pages/PartnerPortal').then(m => ({ default: m.PartnerPortal })))
const X12Acks = lazy(() => import('./pages/X12Acks').then(m => ({ default: m.X12Acks })))
const As2Receipts = lazy(() => import('./pages/As2Receipts').then(m => ({ default: m.As2Receipts })))
const MessageBrowser = lazy(() => import('./pages/MessageBrowser').then(m => ({ default: m.MessageBrowser })))
const Alerts = lazy(() => import('./pages/Operations').then(m => ({ default: m.Alerts })))
const Assistant = lazy(() => import('./pages/Operations').then(m => ({ default: m.Assistant })))
const ImportMirth = lazy(() => import('./pages/Operations').then(m => ({ default: m.ImportMirth })))
const Partners = lazy(() => import('./pages/Partners').then(m => ({ default: m.Partners })))
const InvoiceSetup = lazy(() => import('./pages/InvoiceSetup').then(m => ({ default: m.InvoiceSetup })))
const Profiles = lazy(() => import('./pages/Profiles').then(m => ({ default: m.Profiles })))
const ProfileEditor = lazy(() => import('./pages/Profiles').then(m => ({ default: m.ProfileEditor })))
const Held = lazy(() => import('./pages/Held').then(m => ({ default: m.Held })))
const Trace = lazy(() => import('./pages/Trace').then(m => ({ default: m.Trace })))
const Portal = lazy(() => import('./pages/Portal').then(m => ({ default: m.Portal })))
const FlowPage = lazy(() => import('./pages/Portal').then(m => ({ default: m.FlowPage })))
const HealthPage = lazy(() => import('./pages/Health').then(m => ({ default: m.HealthPage })))
const Configuration = lazy(() => import('./pages/Configuration').then(m => ({ default: m.Configuration })))
const Settings = lazy(() => import('./pages/Settings').then(m => ({ default: m.Settings })))
const Backup = lazy(() => import('./pages/Backup').then(m => ({ default: m.Backup })))
const Schedules = lazy(() => import('./pages/Operations').then(m => ({ default: m.Schedules })))
const Certificates = lazy(() => import('./pages/Certificates').then(m => ({ default: m.Certificates })))
const CopilotPage = lazy(() => import('./pages/Copilot').then(m => ({ default: m.CopilotPage })))
const InterfaceInventory = lazy(() => import('./pages/InterfaceInventory').then(m => ({ default: m.InterfaceInventory })))
const DocumentRouter = lazy(() => import('./pages/DocumentRouter').then(m => ({ default: m.DocumentRouter })))

const COLORS: [string, string][] = [['', 'None'], ['#1f6feb', 'Blue'], ['#0f7b4f', 'Green'], ['#b45309', 'Amber'], ['#b91c1c', 'Red'], ['#7c3aed', 'Purple'], ['#0e7490', 'Teal']]

/** Per-user colour (Mirth: background colour per user), for example to see at once which server or role you are working in. */
function UserColor({ value, onClose, onSaved }: { value: string; onClose: () => void; onSaved: (c: string) => void }) {
  const [c, setC] = useState(value)
  const [error, setError] = useState<string | null>(null)
  async function save() { try { const r = await api<{ color: string }>('/api/me/color', { method: 'PUT', body: { color: c } }); onSaved(r.color); onClose() } catch (e) { setError((e as Error).message) } }
  return (
    <Modal title="My colour" onClose={onClose}>
      <div className="stack" data-testid="user-color">
        <p className="small muted">Shown as a stripe at the top of every page and on the menu header, only for you. Handy when you work in several servers or tenants.</p>
        <div className="row wrap">{COLORS.map(([v, l]) => <button key={l} type="button" className={c === v ? 'primary' : ''} onClick={() => setC(v)} aria-label={l}>
          <span style={{ display: 'inline-block', width: 14, height: 14, borderRadius: 3, background: v || 'transparent', border: '1px solid #9aa4b2', marginRight: 6, verticalAlign: 'middle' }} />{l}</button>)}</div>
        <Field label="Or any colour"><input type="color" value={c || '#1f6feb'} onChange={e => setC(e.target.value)} aria-label="Colour" /></Field>
        <ErrorText error={error} />
        <div className="row"><button className="primary" onClick={save}>Save</button><button onClick={onClose}>Cancel</button></div>
      </div>
    </Modal>
  )
}

function Item({ to, icon, label, end }: { to: string; icon: string; label: string; end?: boolean }) {
  return <NavLink to={to} end={end} title={label}><Icon name={icon} /><span className="nav-label">{label}</span></NavLink>
}

/** Two-step sign-in with an authenticator app (Microsoft Authenticator, Google Authenticator, 1Password and others). */
function TwoStep({ onClose }: { onClose: () => void }) {
  const { me, refresh } = useAuth()
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null)
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const on = !!me?.mfaEnabled
  async function start() { setError(null); try { setSetup(await api('/api/auth/mfa/setup', { method: 'POST' })) } catch (e) { setError((e as Error).message) } }
  async function enable() { setError(null); try { await api('/api/auth/mfa/enable', { body: { code } }); toast.success('Two-step sign-in is on.'); await refresh(); onClose() } catch (e) { setError((e as Error).message) } }
  async function disable() { setError(null); try { await api('/api/auth/mfa/disable', { body: { code, password } }); toast.success('Two-step sign-in is off.'); await refresh(); onClose() } catch (e) { setError((e as Error).message) } }
  return (
    <Modal title="Two-step sign-in" onClose={onClose}>
      <div className="stack" data-testid="two-step">
        <ErrorText error={error} />
        {on ? <>
          <p>Two-step sign-in is <b>on</b>. Each sign-in asks for a code from your authenticator app.</p>
          <p className="small muted">To switch it off, enter your password and a current code. If you lost your phone, ask an administrator to reset it on the Users page.</p>
          <Field label="Password"><input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" /></Field>
          <Field label="Current code"><input value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" aria-label="Authenticator code" /></Field>
          <div className="row"><button className="danger" disabled={code.length !== 6 || !password} onClick={disable}>Switch off</button><button onClick={onClose}>Close</button></div>
        </> : !setup ? <>
          <p>Protect your account with a second step: after your password, enter a 6-digit code from an authenticator app on your phone.</p>
          <div className="row"><button className="primary" onClick={start}>Set it up</button><button onClick={onClose}>Not now</button></div>
        </> : <>
          <ol className="small" style={{ paddingLeft: 18 }}>
            <li>Open your authenticator app and add an account. On a phone you can <a href={setup.uri}>open this link</a>; otherwise choose &quot;enter a setup key&quot;.</li>
            <li>Account name: <b>{me?.email}</b>. Key (time based): <code className="mono" data-testid="totp-secret" style={{ wordBreak: 'break-all' }}>{setup.secret.replace(/(.{4})/g, '$1 ').trim()}</code></li>
            <li>Type the 6-digit code the app shows.</li>
          </ol>
          <Field label="Code"><input value={code} onChange={e => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" aria-label="Authenticator code" autoFocus /></Field>
          <div className="row"><button className="primary" disabled={code.length !== 6} onClick={enable}>Switch on</button><button onClick={onClose}>Cancel</button></div>
        </>}
      </div>
    </Modal>
  )
}

function ChangeOwnPassword({ onClose }: { onClose: () => void }) {
  const { logout } = useAuth()
  const [f, setF] = useState({ currentPassword: '', newPassword: '', again: '' })
  const [error, setError] = useState<string | null>(null)
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (f.newPassword !== f.again) { setError('The new passwords do not match.'); return }
    try { await api('/api/auth/change-password', { body: { currentPassword: f.currentPassword, newPassword: f.newPassword } }); logout() } catch (err) { setError((err as Error).message) }
  }
  return (
    <Modal title="Change password" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <p className="muted small">Use at least 12 characters with upper case, lower case, a digit and a symbol. You will sign in again afterwards.</p>
        <Field label="Current password"><input type="password" required value={f.currentPassword} onChange={e => setF({ ...f, currentPassword: e.target.value })} autoComplete="current-password" /></Field>
        <Field label="New password"><input type="password" required value={f.newPassword} onChange={e => setF({ ...f, newPassword: e.target.value })} autoComplete="new-password" /></Field>
        <Field label="Repeat new password"><input type="password" required value={f.again} onChange={e => setF({ ...f, again: e.target.value })} autoComplete="new-password" /></Field>
        <ErrorText error={error} />
        <button className="primary">Change password</button>
      </form>
    </Modal>
  )
}

function TenantSwitcher() {
  const { me, tenantOverride, setTenantOverride } = useAuth()
  const { data } = useAsync(() => (me?.role === 'SuperAdmin' ? api<{ id: string; name: string }[]>('/api/tenants') : Promise.resolve([])), [me?.role])
  if (me?.role !== 'SuperAdmin' || !data) return null
  return (
    <select value={tenantOverride ?? ''} onChange={e => { setTenantOverride(e.target.value || null); location.reload() }} aria-label="Working tenant">
      <option value="">My tenant ({me.tenantName})</option>
      {data.filter(t => t.id !== me.tenantId).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
    </select>
  )
}

function Shell() {
  const { me, logout, can } = useAuth()
  const [collapsed, setCollapsed] = useState(localStorage.getItem('nb.collapsed') === '1')
  const [menu, setMenu] = useState(false)
  const [pw, setPw] = useState(false)
  const [twoStep, setTwoStep] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const [pub, setPub] = useState<PublicSettings | null>(null)
  const [color, setColor] = useState('')
  const [colorOpen, setColorOpen] = useState(false)
  useEffect(() => { api<{ color: string }>('/api/me/color').then(r => setColor(r.color)).catch(() => {}) }, [])
  useEffect(() => { getPublicSettings().then(p => { setPub(p); if (p.environmentName) document.title = `[${p.environmentName}] NexBridge` }) }, [])
  // idle sign-out (Settings > Server)
  useEffect(() => {
    const minutes = pub?.autoLogoutMinutes ?? 0
    if (!minutes) return
    let last = Date.now()
    const touch = () => { last = Date.now() }
    const evs = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart']
    evs.forEach(e => window.addEventListener(e, touch, { passive: true }))
    const t = setInterval(() => { if (Date.now() - last > minutes * 60000) { session.token = null; logout() } }, 20000)
    return () => { clearInterval(t); evs.forEach(e => window.removeEventListener(e, touch)) }
  }, [pub?.autoLogoutMinutes, logout])
  const loc = useLocation()
  useEffect(() => { setDrawer(false); setMenu(false) }, [loc.pathname])
  const toggle = () => { const n = !collapsed; setCollapsed(n); localStorage.setItem('nb.collapsed', n ? '1' : '0') }
  const initials = (me?.displayName || me?.email || '?').split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(s => s[0]!.toUpperCase()).join('')
  const sub = me?.role === 'SuperAdmin' ? 'Platform Administration' : me?.tenantName
  const page = (el: ReactNode, fill = false) => <div className={`page ${fill ? 'fill' : ''}`}><Suspense fallback={<p className="muted pad">Loading…</p>}>{el}</Suspense></div>

  return (
    <div className="shell">
      {drawer && <div className="backdrop" onClick={() => setDrawer(false)} aria-hidden />}
      <aside className={`${collapsed ? 'collapsed' : ''} ${drawer ? 'open' : ''}`} aria-label="Main menu">
        <div className="side-head" style={color ? { boxShadow: `inset 0 4px 0 ${color}` } : undefined}>
          <div className="logo">NB</div>
          <div className="side-title"><strong>NexBridge</strong><span>{sub}</span></div>
          <button className="collapse" onClick={toggle} aria-label={collapsed ? 'Expand menu' : 'Collapse menu'}><Icon name={collapsed ? 'chevronRight' : 'chevronLeft'} size={18} /></button>
        </div>
        <nav>
          <div className="section">Operations</div>
          <Item to="/" icon="dashboard" label="Dashboard" end />
          <Item to="/copilot" icon="assistant" label="Copilot" />
          <Item to="/channels" icon="channels" label="Channels" />
          <Item to="/router" icon="filter" label="Document router" />
          <Item to="/messages" icon="messages" label="Messages" />
          <Item to="/message-browser" icon="search" label="Message browser" />
          <Item to="/as2-receipts" icon="shield" label="AS2 receipts" />
          <Item to="/transactions" icon="portal" label="Transactions" />
            <Item to="/portal-partners" icon="users" label="Partner portal" />
            <Item to="/x12-acks" icon="check" label="997 tracking" />
          <Item to="/guides" icon="code" label="EDI guides" />
          <Item to="/monitoring" icon="health" label="Health" />
          <Item to="/alerts" icon="alerts" label="Alerts" />
          <Item to="/schedules" icon="schedule" label="Schedules" />
          <div className="section">Integration Portal</div>
          <Item to="/portal" icon="portal" label="Flows" />
          <Item to="/held" icon="hold" label="Held documents" />
          <Item to="/trace" icon="search" label="Find a document" />
          <Item to="/profiles" icon="profile" label="Vendor profiles" />
          {can('Editor') && <Item to="/invoices" icon="invoice" label="Invoice setup" />}
          <div className="section">Design</div>
          <Item to="/mappings" icon="mapping" label="Mapping Studio" />
          <Item to="/code-library" icon="code" label="Code library" />
          <Item to="/configuration" icon="key" label="Configuration" />
          <Item to="/certificates" icon="shield" label="Certificates" />
          <Item to="/partners" icon="users" label="Partners" />
          {can('Editor') && <Item to="/import" icon="import" label="Import from Mirth" />}
          <Item to="/inventory" icon="search" label="Interface inventory" />
          {can('Editor') && <Item to="/environments" icon="import" label="Environments" />}
          <Item to="/api-tokens" icon="key" label="API tokens" />
          <Item to="/security" icon="shield" label="Security" />
          <div className="section">Help</div>
          <Item to="/assistant" icon="assistant" label="Assistant" />
          {can('Admin') && <div className="section">Administration</div>}
          {can('Admin') && <Item to="/users" icon="users" label="Users" />}
          {can('Admin') && <Item to="/audit" icon="audit" label="Audit log" />}
          {can('Admin') && <Item to="/backup" icon="import" label="Backup" />}
          {can('Admin') && <Item to="/settings" icon="gear" label="Settings" />}
          {can('Super') && <Item to="/tenants" icon="tenants" label="Tenants" />}
        </nav>
        <div className="who">
          <button className="avatar" title={`${me?.email ?? ''} · account menu`} onClick={() => setMenu(m => !m)} aria-label="Account menu" aria-expanded={menu}>{initials}</button>
          <div className="who-text"><strong>{me?.displayName || me?.email}</strong><span>{me?.role} · {me?.tenantName}</span></div>
          <button className="gear" onClick={() => setMenu(m => !m)} aria-label="Account settings" aria-expanded={menu}><Icon name="gear" size={20} /></button>
          {menu && (
            <div className="usermenu" onMouseLeave={() => setMenu(false)}>
              <div className="um-head"><strong>{me?.displayName || me?.email}</strong><span>{me?.role} · {me?.tenantName}</span></div>
              <TenantSwitcher />
              <button onClick={() => { setMenu(false); setPw(true) }}><Icon name="key" size={16} /> Change password</button>
              <button onClick={() => { setMenu(false); setTwoStep(true) }}><Icon name="key" size={16} /> Two-step sign-in{me?.mfaEnabled ? ' (on)' : ''}</button>
              <button onClick={() => { setMenu(false); setColorOpen(true) }}><Icon name="gear" size={16} /> My colour</button>
              <button onClick={() => { session.token = null; logout() }}><Icon name="logout" size={16} /> Sign out</button>
            </div>
          )}
        </div>
      </aside>
      <main style={color ? { borderTop: `5px solid ${color}` } : undefined} data-user-color={color || undefined}>
        {pub?.environmentName && <div className="envbar" style={{ background: pub.environmentColor }} data-testid="envbar">{pub.environmentName}</div>}
        <div className="topbar">
          <button className="menu-btn" onClick={() => setDrawer(true)} aria-label="Open menu"><Icon name="menu" size={22} /></button>
          <div className="logo">NB</div><strong>NexBridge</strong><span className="muted small">{sub}</span>
        </div>
        <Routes>
          <Route path="/" element={page(<Dashboard />)} />
          <Route path="/channels" element={page(<Channels />, true)} />
          <Route path="/channels/:id" element={page(<ChannelEditor />)} />
          <Route path="/router" element={page(<DocumentRouter />)} />
          <Route path="/copilot" element={page(<CopilotPage />)} />
          <Route path="/inventory" element={page(<InterfaceInventory />)} />
          <Route path="/messages" element={page(<Messages />, true)} />
          <Route path="/message-browser" element={page(<MessageBrowser />, true)} />
          <Route path="/as2-receipts" element={page(<As2Receipts />, true)} />
          <Route path="/x12-acks" element={page(<X12Acks />, true)} />
          <Route path="/guides" element={page(<Guides />, true)} />
          <Route path="/transactions" element={page(<Transactions />, true)} />
          <Route path="/portal-partners" element={page(<PortalPartners />, true)} />
          <Route path="/api-tokens" element={page(<ApiTokens />, true)} />
          <Route path="/security" element={page(<Security />)} />
          <Route path="/environments" element={page(<Environments />)} />
          <Route path="/monitoring" element={page(<HealthPage />, true)} />
          <Route path="/mappings" element={page(<Mappings />, true)} />
          <Route path="/mappings/:id" element={page(<MappingStudio />)} />
          <Route path="/code-library" element={page(<CodeLibrary />, true)} />
          <Route path="/schedules" element={page(<Schedules />, true)} />
          <Route path="/alerts" element={page(<Alerts />, true)} />
          <Route path="/assistant" element={page(<Assistant />)} />
          <Route path="/partners" element={page(<Partners />)} />
            <Route path="/profiles" element={page(<Profiles />, true)} />
            <Route path="/profiles/:id" element={page(<ProfileEditor />)} />
            <Route path="/held" element={page(<Held />, true)} />
            <Route path="/portal" element={page(<Portal />, true)} />
            <Route path="/portal/flows/:id" element={page(<FlowPage />)} />
            <Route path="/trace" element={page(<Trace />)} />
            {can('Editor') && <Route path="/invoices" element={page(<InvoiceSetup />)} />}
          <Route path="/configuration" element={page(<Configuration />, true)} />
          <Route path="/certificates" element={page(<Certificates />, true)} />
          {can('Editor') && <Route path="/import" element={page(<ImportMirth />)} />}
          {can('Admin') && <Route path="/users" element={page(<Users />, true)} />}
          {can('Admin') && <Route path="/backup" element={page(<Backup />)} />}
          {can('Admin') && <Route path="/settings" element={page(<Settings />)} />}
          {can('Admin') && <Route path="/audit" element={page(<AuditLog />, true)} />}
          {can('Super') && <Route path="/tenants" element={page(<Tenants />, true)} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      {pw && <ChangeOwnPassword onClose={() => setPw(false)} />}
      {twoStep && <TwoStep onClose={() => setTwoStep(false)} />}
      {colorOpen && <UserColor value={color} onClose={() => setColorOpen(false)} onSaved={setColor} />}
      <ToastContainer />
    </div>
  )
}

function Gate() {
  const { me, loading } = useAuth()
  if (loading) return <p className="muted pad">Loading…</p>
  if (!me) return <Login />
  if (me.mustChangePassword) return <ChangePassword />
  // trading partners get the partner portal only
  if (me.role === 'Partner') return <Suspense fallback={<p className="muted pad">Loading…</p>}><PartnerPortal /></Suspense>
  return <Shell />
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Gate />
      </AuthProvider>
    </BrowserRouter>
  )
}
