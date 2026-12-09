export type Role = 'SuperAdmin' | 'TenantAdmin' | 'Editor' | 'Viewer' | 'Partner'

export interface Me {
  mfaEnabled?: boolean
  id: string
  email: string
  displayName: string
  role: Role
  tenantId: string
  tenantName: string
  mustChangePassword: boolean
}

export interface FilterRule { operator: 'AND' | 'OR'; field: string; condition: string; values: string[]; ignoreCase: boolean; name: string; enabled: boolean }
export interface Script { language: string; code: string; enabled: boolean; inType?: string; outType?: string; inSeparators?: string; outSeparators?: string; outTemplate?: string; rules?: FilterRule[] | null }
export interface MappingRef { mappingId: string; enabled: boolean }
export interface X12Options { enabled: boolean; ackKind: string; rejectInvalid: boolean; guide?: string }
export interface GuideSummary { id: string; guide: string; version: string; set: string; functionalId: string; title: string; status: string; source: string; covered: string[]; notCovered: string[]; loops: number; segments: number; rules: number; channels: string[] }
export interface Connector {
  type: string; settings: Record<string, string>; name?: string; enabled?: boolean
  filter?: Script | null; transformer?: Script | null; mapping?: MappingRef | null; sendsAck?: boolean; waitForPrevious?: boolean
  responseTransformer?: Script | null; reattach?: boolean
}
export interface AttachmentOptions { mode: 'none' | 'regex' | 'hl7' | 'entire'; pattern: string; mimeType: string; minLength: number }
export interface InvoiceRuleRef { enabled: boolean; rule: string; customerId: number; vendorName: string; allowedVariance: number; decimalPoints?: number | null; whenNotBalanced: 'error' | 'flag' }
export interface InvoiceRuleInfo { key: string; id: number; title: string; family: string; whatItDoes: string; whenToUse: string; common: boolean }
export interface MetadataColumn { name: string; from: 'raw' | 'transformed'; kind: 'hl7' | 'x12' | 'json' | 'xml' | 'regex'; path: string }
export interface ChannelConfig {
  source: Connector
  invoiceRule?: InvoiceRuleRef | null
  profile?: { profileId: string; enabled: boolean } | null
  dependsOn?: string[]
  metadata?: MetadataColumn[]
  attachments?: AttachmentOptions | null
  preprocessor?: Script | null
  filter?: Script | null
  transformer?: Script | null
  mapping?: MappingRef | null
  x12?: X12Options | null
  destinations: Connector[]
  sourceScript?: Script | null
  deployScript?: Script | null
  undeployScript?: Script | null
  postprocessor?: Script | null
  maxRetries: number
  retryBackoffSeconds: number
  retentionDays?: number | null
  contentRetentionDays?: number | null
  archiveBeforePrune?: boolean | null
}
export interface ChannelState { state: string; error?: string | null; deployedAt?: string | null; received: number; errors: number }
export interface Channel {
  id: string; name: string; description: string; enabled: boolean; revision: number
  state: ChannelState; sourceType: string; destinationCount: number; config?: ChannelConfig
  updatedAt: string
  group?: string; tags?: string[]; paused?: boolean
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

/** Headers for calls that cannot use api() (file downloads). */
export function authHeaders(): Record<string, string> {
  const h: Record<string, string> = {}
  if (session.token) h['Authorization'] = `Bearer ${session.token}`
  if (session.tenant) h['X-Tenant-Id'] = session.tenant
  return h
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

// ---------- mapping studio ----------
export interface Step { op: string; args: Record<string, string> }
export interface Condition { source: string; op: string; value: string }
export interface FormatOptions {
  delimiter: string; sheet?: string; hasHeader: boolean; rowsPath: string; eachRowIsDocument: boolean; rootName: string; pretty: boolean
  setId: string; senderQualifier: string; senderId: string; receiverQualifier: string; receiverId: string
  usage: string; version: string; groupVersion: string; newLines: boolean; fixedLayout?: string
}
export interface MappingDef {
  sourceFormat: string; targetFormat: string; source: FormatOptions; target: FormatOptions
  rules: unknown[]; groups: unknown[]; lookups: Record<string, Record<string, string>>
  sourceSample?: string | null; targetSample?: string | null
}
export interface Link {
  id: string; sources: string[]; target: string; constant?: string | null; join: string
  steps: Step[]; default?: string | null; when?: Condition | null; summary: string
}
export interface FieldNode {
  path: string; name: string; label?: string | null; kind: string; sample?: string | null; type?: string | null; required: boolean; children: FieldNode[]
}
export interface MappingSummary {
  id: string; name: string; description: string; status: string; revision: number; publishedRevision?: number | null
  hasUnpublishedChanges: boolean; reviewNote?: string | null; updatedBy: string; updatedAt: string
  sourceFormat: string; targetFormat: string; definition?: MappingDef
}
export interface StepInfo { op: string; label: string; help: string; args: string[] }
export interface MappingCatalog {
  formats: string[]; steps: StepInfo[]; x12Sets: { code: string; name: string }[]; conditions: string[]
}

export const defaultOptions = (): FormatOptions => ({
  delimiter: ",", hasHeader: true, rowsPath: "", eachRowIsDocument: false, rootName: "root", pretty: true,
  setId: "", senderQualifier: "ZZ", senderId: "", receiverQualifier: "ZZ", receiverId: "", usage: "P", version: "00401", groupVersion: "004010", newLines: false,
})

export const emptyMapping = (): MappingDef => ({
  sourceFormat: "json", targetFormat: "json", source: defaultOptions(), target: defaultOptions(), rules: [], groups: [], lookups: {},
})

export interface PublicSettings { environmentName: string; environmentColor: string; autoLogoutMinutes: number; loginNotice: string; requireConsent: boolean }
let publicSettings: Promise<PublicSettings> | null = null
/** Environment name and colour, idle sign-out and the login notice. Read once per page load. */
export function getPublicSettings(): Promise<PublicSettings> {
  publicSettings ??= fetch('/api/settings/public').then(r => r.json() as Promise<PublicSettings>).catch(() => ({ environmentName: '', environmentColor: '#0f7b4f', autoLogoutMinutes: 0, loginNotice: '', requireConsent: false }))
  return publicSettings
}