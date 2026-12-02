export type Role = 'SuperAdmin' | 'TenantAdmin' | 'Editor' | 'Viewer'

export interface Me {
  id: string
  email: string
  displayName: string
  role: Role
  tenantId: string
  tenantName: string
  mustChangePassword: boolean
}

export interface Script { language: string; code: string; enabled: boolean }
export interface Connector { type: string; settings: Record<string, string>; name?: string; enabled?: boolean; filter?: Script | null; transformer?: Script | null }
export interface ChannelConfig {
  source: Connector
  preprocessor?: Script | null
  filter?: Script | null
  transformer?: Script | null
  destinations: Connector[]
  maxRetries: number
  retryBackoffSeconds: number
}
export interface ChannelState { state: string; error?: string | null; deployedAt?: string | null; received: number; errors: number }
export interface Channel {
  id: string; name: string; description: string; enabled: boolean; revision: number
  state: ChannelState; sourceType: string; destinationCount: number; config?: ChannelConfig
  updatedAt: string
}
export interface FieldDef { key: string; label: string; kind: string; required: boolean; default?: string | null; help?: string | null; options?: string[] | null }
export interface ConnectorDef { type: string; label: string; role: string; description: string; fields: FieldDef[] }

const TOKEN_KEY = 'nb.token'
const TENANT_KEY = 'nb.tenant'

export const session = {
  get token() { return localStorage.getItem(TOKEN_KEY) },
  set token(v: string | null) { v ? localStorage.setItem(TOKEN_KEY, v) : localStorage.removeItem(TOKEN_KEY) },
  get tenant() { return localStorage.getItem(TENANT_KEY) },
  set tenant(v: string | null) { v ? localStorage.setItem(TENANT_KEY, v) : localStorage.removeItem(TENANT_KEY) },
}

export class ApiError extends Error {
  status: number
  code?: string
  constructor(status: number, message: string, code?: string) { super(message); this.status = status; this.code = code }
}

let onUnauthorized: () => void = () => {}
let onPasswordChange: () => void = () => {}
export const hooks = {
  set unauthorized(fn: () => void) { onUnauthorized = fn },
  set passwordChange(fn: () => void) { onPasswordChange = fn },
}

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = {}
  if (init.body !== undefined) headers['Content-Type'] = 'application/json'
  if (session.token) headers['Authorization'] = `Bearer ${session.token}`
  if (session.tenant) headers['X-Tenant-Id'] = session.tenant
  const res = await fetch(path, {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    headers,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  })
  if (res.status === 204) return undefined as T
  const text = await res.text()
  const data = text ? safeParse(text) : undefined
  if (!res.ok) {
    const d = data as { error?: string; code?: string } | undefined
    if (res.status === 401 && path !== '/api/auth/login') onUnauthorized()
    if (res.status === 403 && d?.code === 'password_change_required') onPasswordChange()
    throw new ApiError(res.status, d?.error ?? `Request failed (${res.status})`, d?.code)
  }
  return data as T
}

function safeParse(t: string): unknown {
  try { return JSON.parse(t) } catch { return { error: t } }
}

export const emptyConfig = (): ChannelConfig => ({
  source: { type: 'file', settings: { directory: 'inbox', pattern: '*', pollSeconds: '5' } },
  destinations: [{ name: 'Destination 1', type: 'file', enabled: true, settings: { directory: 'outbox', fileName: '{{source.filename}}' } }],
  maxRetries: 5,
  retryBackoffSeconds: 5,
})
