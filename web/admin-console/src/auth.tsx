import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, hooks, session, type Me } from './api'

interface AuthCtx {
  me: Me | null
  loading: boolean
  login: (email: string, password: string, code?: string, assertion?: unknown) => Promise<Me>
  logout: () => void
  refresh: () => Promise<void>
  can: (min: 'Viewer' | 'Editor' | 'Admin' | 'Super') => boolean
  tenantOverride: string | null
  setTenantOverride: (id: string | null) => void
}

const Ctx = createContext<AuthCtx>(null!)
export const useAuth = () => useContext(Ctx)

const rank: Record<string, number> = { Viewer: 1, Editor: 2, TenantAdmin: 3, SuperAdmin: 4 }
const need: Record<string, number> = { Viewer: 1, Editor: 2, Admin: 3, Super: 4 }

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null)
  const [loading, setLoading] = useState(!!session.token)
  const [tenantOverride, setTenant] = useState<string | null>(session.tenant)

  const logout = useCallback(() => { session.token = null; session.tenant = null; setTenant(null); setMe(null) }, [])

  const refresh = useCallback(async () => {
    if (!session.token) { setMe(null); setLoading(false); return }
    try { setMe(await api<Me>('/api/auth/me')) } catch { logout() } finally { setLoading(false) }
  }, [logout])

  useEffect(() => {
    // returning from single sign-on: the token arrives in the address fragment
    const m = location.hash.match(/sso=([^&]+)/)
    if (m) { session.token = decodeURIComponent(m[1]); session.tenant = null; history.replaceState(null, '', location.pathname + location.search) }
    hooks.unauthorized = logout; refresh()
  }, [logout, refresh])
  useEffect(() => { hooks.passwordChange = () => setMe(m => (m ? { ...m, mustChangePassword: true } : m)) }, [])

  const login = useCallback(async (email: string, password: string, code?: string, assertion?: unknown) => {
    const r = await api<{ token: string; user: Me }>('/api/auth/login', { body: { email, password, code, assertion } })
    session.token = r.token
    session.tenant = null
    setTenant(null)
    setMe(r.user)
    return r.user
  }, [])

  const value = useMemo<AuthCtx>(() => ({
    me, loading, login, logout, refresh,
    can: min => !!me && rank[me.role] >= need[min],
    tenantOverride,
    setTenantOverride: id => { session.tenant = id; setTenant(id) },
  }), [me, loading, login, logout, refresh, tenantOverride])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
