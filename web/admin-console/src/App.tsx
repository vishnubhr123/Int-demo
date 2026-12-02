import { BrowserRouter, Navigate, NavLink, Route, Routes } from 'react-router-dom'
import { api } from './api'
import { AuthProvider, useAuth } from './auth'
import { AuditLog, Tenants, Users } from './pages/Admin'
import { ChannelEditor } from './pages/ChannelEditor'
import { Channels } from './pages/Channels'
import { Dashboard } from './pages/Dashboard'
import { ChangePassword, Login } from './pages/Login'
import { Messages } from './pages/Messages'
import { Mappings } from './pages/Mappings'
import { MappingStudio } from './pages/MappingStudio'
import { Alerts, Assistant, ImportMirth, Schedules } from './pages/Operations'
import { useAsync } from './ui'

function TenantSwitcher() {
  const { me, tenantOverride, setTenantOverride } = useAuth()
  const { data } = useAsync(() => (me?.role === 'SuperAdmin' ? api<{ id: string; name: string }[]>('/api/tenants') : Promise.resolve([])), [me?.role])
  if (me?.role !== 'SuperAdmin' || !data) return null
  return (
    <select value={tenantOverride ?? ''} onChange={e => { setTenantOverride(e.target.value || null); location.reload() }} aria-label="Working tenant" className="tenant-select">
      <option value="">My tenant ({me.tenantName})</option>
      {data.filter(t => t.id !== me.tenantId).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
    </select>
  )
}

function Shell() {
  const { me, logout, can } = useAuth()
  return (
    <div className="shell">
      <aside>
        <div className="brand">NexBridge</div>
        <nav>
          <NavLink to="/" end>Dashboard</NavLink>
          <NavLink to="/channels">Channels</NavLink>
          <NavLink to="/messages">Messages</NavLink>
          <NavLink to="/mappings">Mapping Studio</NavLink>
          <NavLink to="/schedules">Schedules</NavLink>
          <NavLink to="/alerts">Alerts</NavLink>
          <NavLink to="/assistant">Assistant</NavLink>
          {can('Editor') && <NavLink to="/import">Import from Mirth</NavLink>}
          {can('Admin') && <NavLink to="/users">Users</NavLink>}
          {can('Admin') && <NavLink to="/audit">Audit log</NavLink>}
          {can('Super') && <NavLink to="/tenants">Tenants</NavLink>}
        </nav>
        <div className="who">
          <TenantSwitcher />
          <div className="small">{me?.displayName || me?.email}</div>
          <div className="small muted">{me?.role} · {me?.tenantName}</div>
          <button onClick={logout}>Sign out</button>
        </div>
      </aside>
      <main>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/channels" element={<Channels />} />
          <Route path="/channels/:id" element={<ChannelEditor />} />
          <Route path="/messages" element={<Messages />} />
          <Route path="/mappings" element={<Mappings />} />
          <Route path="/mappings/:id" element={<MappingStudio />} />
          <Route path="/schedules" element={<Schedules />} />
          <Route path="/alerts" element={<Alerts />} />
          <Route path="/assistant" element={<Assistant />} />
          {can('Editor') && <Route path="/import" element={<ImportMirth />} />}
          {can('Admin') && <Route path="/users" element={<Users />} />}
          {can('Admin') && <Route path="/audit" element={<AuditLog />} />}
          {can('Super') && <Route path="/tenants" element={<Tenants />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}

function Gate() {
  const { me, loading } = useAuth()
  if (loading) return <p className="muted pad">Loading…</p>
  if (!me) return <Login />
  if (me.mustChangePassword) return <ChangePassword />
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
