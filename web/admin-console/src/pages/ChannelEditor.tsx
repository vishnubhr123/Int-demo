import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ApiError, api, authHeaders, emptyConfig, type GuideSummary, type AttachmentOptions, type MetadataColumn, type Channel, type ChannelConfig, type Connector, type ConnectorDef, type InvoiceRuleInfo, type InvoiceRuleRef, type MappingRef, type MappingSummary, type Script } from '../api'
import { useAuth } from '../auth'
import { toast } from '../components/Toast'
import { ChannelDebugger } from '../components/ChannelDebugger'
import { SendMessageModal } from '../components/SendMessageModal'
import { RuleBuilder } from '../components/RuleBuilder'
import { Badge, ErrorText, Field, Modal, fmt, useAsync } from '../ui'
import { diffLines } from './Profiles'

const SNIPPETS: Record<string, string> = {
  'Keep as is': 'return msg;',
  'Upper case': 'return msg.toUpperCase();',
  'Replace delimiter (* to |)': "return msg.split('*').join('|');",
  'Remember a value': "channelMap.put('fileName', sourceMap.get('filename'));\nreturn msg;",
  'JSON: add a field': "var o = JSON.parse(msg);\no.processedAt = DateUtil.now();\nreturn o;",
  'CSV to JSON (first row = header)': "var lines = msg.split(/\\r?\\n/).filter(function(l){return l.length;});\nvar head = lines.shift().split(',');\nreturn lines.map(function(l){var c=l.split(','),o={};head.forEach(function(h,i){o[h.trim()]=c[i];});return o;});",
}
const READER_SNIPPETS: Record<string, string> = {
  'Read new rows from a database': "var db = DatabaseConnectionFactory.createDatabaseConnection('org.postgresql.Driver', $cfg('DB.url'), $cfg('DB.user'), $cfg('DB.password'));\nvar rs = db.executeCachedQuery(\"select id, payload from outbox where sent = false limit 100\");\nvar out = [];\nwhile (rs.next()) out.push(rs.getString('payload'));\ndb.close();\nreturn out;",
  'Call a web service': "var client = new DefaultHttpClient();\nvar get = new HttpGet($cfg('API.url'));\nget.setHeader('Accept', 'application/json');\nvar res = client.execute(get);\nreturn EntityUtils.toString(res.getEntity());",
}
const FILTER_SNIPPETS: Record<string, string> = {
  'Accept everything': 'return true;',
  'Only invoices (X12 810)': "return msg.indexOf('ST*810') >= 0;",
  'Only purchase orders (X12 850)': "return msg.indexOf('ST*850') >= 0;",
  'Skip empty messages': 'return msg.trim().length > 0;',
}

/** Destination types whose system answers, so a response transformer and "reply with" make sense. */
const RESPONDS = new Set(['http', 'soap', 'mllp', 'fhir', 'channel'])
const RESPONSE_SNIPPETS: Record<string, string> = {
  'Keep the answer as is': 'return msg;',
  'JSON answer: keep one field': "var o = JSON.parse(msg);\nreturn o.status;",
  'Fail when the answer says error': "if (msg.indexOf('error') >= 0) throw 'The partner answered with an error: ' + msg;\nreturn msg;",
  'HL7 ACK: keep the MSA code': "var msa = msg.split(/\\r|\\n/).filter(function(s){return s.indexOf('MSA')===0;})[0] || '';\nreturn msa.split('|')[1] || '';",
}

const DATA_TYPES: [string, string][] = [['raw', 'Text (raw)'], ['XML', 'XML'], ['HL7V2', 'HL7 v2'], ['EDI/X12', 'X12 EDI'], ['JSON', 'JSON'], ['DELIMITED', 'Delimited (CSV)']]
const NO_TEST = new Set(['channel', 'script'])
interface TestResult { ok: boolean; message: string; milliseconds: number; steps: string[] }

/** Tries the connection with the settings on screen. Saved passwords are filled in on the server. */
function TestConnection({ value, role, channelId, name }: { value: Connector; role: 'source' | 'destination'; channelId?: string; name?: string }) {
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<TestResult | null>(null)
  if (NO_TEST.has(value.type)) return null
  async function run() {
    setBusy(true); setRes(null)
    try { setRes(await api<TestResult>('/api/connectors/test', { body: { type: value.type, settings: value.settings, channelId, name, role } })) }
    catch (e) { setRes({ ok: false, message: (e as Error).message, milliseconds: 0, steps: [] }) }
    finally { setBusy(false) }
  }
  return (
    <div className="conn-test" data-testid="conn-test">
      <button className="sm" onClick={run} disabled={busy}>{busy ? 'Testing…' : 'Test connection'}</button>
      {res && (
        <div className={`conn-result ${res.ok ? 'ok' : 'bad'}`} role="status">
          <strong>{res.ok ? 'Connected' : 'Not connected'}</strong> <span>{res.message}</span>
          {res.milliseconds > 0 && <span className="muted small"> ({res.milliseconds} ms)</span>}
          {res.steps.length > 0 && <ul className="small">{res.steps.map((s, i) => <li key={i}>{s}</li>)}</ul>}
        </div>
      )}
    </div>
  )
}

interface CertLite { id: string; name: string; kind: 'client' | 'ca'; subject: string; expiresInDays?: number | null }

function ConnectorForm({ defs, role, value, onChange, channelId, name, destNames }: { defs: ConnectorDef[]; role: 'source' | 'destination'; value: Connector; onChange: (c: Connector) => void; channelId?: string; name?: string; destNames?: string[] }) {
  const list = defs.filter(d => d.role === 'both' || d.role === role)
  const def = list.find(d => d.type === value.type) ?? defs.find(d => d.type === value.type)
  const usesCerts = !!def?.fields.some(f => f.key === 'clientCertificateName')
  const certs = useAsync(() => usesCerts ? api<CertLite[]>('/api/certificates') : Promise.resolve([] as CertLite[]), [usesCerts])
  const picksChannel = role === 'destination' && !!def?.fields.some(f => f.key === 'targetChannel')
  const others = useAsync(() => picksChannel ? api<{ id: string; name: string }[]>('/api/channels') : Promise.resolve([] as { id: string; name: string }[]), [picksChannel])
  const special = (key: string, v: string, set: (nv: string) => void) => {
    if (key === 'targetChannel' && picksChannel) {
      const names = (others.data ?? []).filter(c => c.id !== channelId).map(c => c.name).sort((a, b) => a.localeCompare(b))
      return <select value={v} onChange={e => set(e.target.value)} aria-label="Channel">
        <option value="">None (the script routes with router.routeMessage)</option>
        {names.map(n => <option key={n} value={n}>{n}</option>)}
        {v && !names.includes(v) && <option value={v}>{v} (not found)</option>}
      </select>
    }
    if (key === 'respondFrom' && role === 'source')
      return <select value={v || 'auto'} onChange={e => set(e.target.value)} aria-label="Reply with">
        <option value="auto">The usual reply (message id or ACK)</option>
        {(destNames ?? []).map(n => <option key={n} value={n}>What destination “{n}” answered</option>)}
      </select>
    if (key === 'clientCertificateName' || key === 'trustedCaName') {
      const kind = key === 'clientCertificateName' ? 'client' : 'ca'
      return <select value={v} onChange={e => set(e.target.value)} aria-label={key}>
        <option value="">None</option>
        {(certs.data ?? []).filter(c => c.kind === kind).map(c => <option key={c.id} value={c.name}>{c.name}{c.expiresInDays != null && c.expiresInDays < 30 ? ` (expires in ${c.expiresInDays} days)` : ''}</option>)}
        {v && !(certs.data ?? []).some(c => c.name === v) && <option value={v}>{v} (not found)</option>}
      </select>
    }
    return null
  }
  return (
    <div className="stack">
      <TestConnection value={value} role={role} channelId={channelId} name={name} />
      <Field label="Type" help={def?.description}>
        <select value={value.type} onChange={e => {
          // keep what the new type also has (for example the File content template and the file name), so a change of type loses nothing it could use
          const next = list.find(d => d.type === e.target.value)
          const keep = Object.fromEntries(Object.entries(value.settings).filter(([k, v]) => v !== '' && next?.fields.some(f => f.key === k)))
          const dropped = Object.keys(value.settings).filter(k => value.settings[k] && !(k in keep))
          if (dropped.length && !confirm(`${next?.label ?? e.target.value} has no ${dropped.join(', ')} setting; those values are removed. Change the type?`)) return
          onChange({ ...value, type: e.target.value, settings: keep })
        }}>
          {list.map(d => <option key={d.type} value={d.type}>{d.label}</option>)}
        </select>
      </Field>
      <div className="grid2">
        {def?.fields.map(f => {
          const v = value.settings[f.key] ?? ''
          const set = (nv: string) => onChange({ ...value, settings: { ...value.settings, [f.key]: nv } })
          const ph = f.default ?? ''
          return (
            <Field key={f.key} label={f.label + (f.required ? ' *' : '')} help={f.help}>
              {special(f.key, v, set) ?? (f.kind === 'select' ? (
                <select value={v || f.default || ''} onChange={e => set(e.target.value)}>{f.options?.map(o => <option key={o}>{o}</option>)}</select>
              ) : f.kind === 'bool' ? (
                <select value={v || f.default || 'false'} onChange={e => set(e.target.value)}><option>true</option><option>false</option></select>
              ) : f.kind === 'textarea' ? (
                <textarea rows={3} value={v} placeholder={ph} onChange={e => set(e.target.value)} />
              ) : (
                <input type={f.kind === 'password' ? 'password' : f.kind === 'number' ? 'number' : 'text'} value={v} placeholder={ph}
                  autoComplete="off" onChange={e => set(e.target.value)} />
              ))}
            </Field>
          )
        })}
      </div>
    </div>
  )
}

function ScriptEditor({ title, help, value, onChange, kind, snippets, canCs }: {
  title: string; help: string; value?: Script | null; onChange: (s: Script | null) => void; kind: 'filter' | 'transform'
  snippets: Record<string, string>; canCs: boolean
}) {
  const [testing, setTesting] = useState(false)
  const s = value ?? { language: 'javascript', code: '', enabled: true }
  const rulesMode = kind === 'filter' && s.rules != null
  return (
    <div className="card">
      {kind === 'filter' && (
        <div className="seg" role="tablist" aria-label="How the filter is made" style={{ marginBottom: 8 }}>
          <button type="button" className={rulesMode ? 'on' : ''} onClick={() => onChange({ ...s, rules: s.rules ?? [], code: s.code })} data-testid="filter-rules-mode">Rules (no code)</button>
          <button type="button" className={!rulesMode ? 'on' : ''} onClick={() => onChange(s.code.trim() ? { ...s, rules: null } : null)}>Script</button>
        </div>
      )}
      {rulesMode ? (
        <>
          <div><strong>{title}</strong><div className="small muted">Accept only the messages that match these rules. Fields: X12 like BIG.02 or ST.01, HL7 like PID.5.1, XML or JSON like order/id, map:name for a map value.</div></div>
          <RuleBuilder rules={s.rules ?? []} onChange={r => onChange({ ...s, rules: r, language: 'mirth', code: '' })} />
          <div className="row"><button type="button" onClick={() => setTesting(true)} disabled={(s.rules ?? []).length === 0}>Test with sample data</button></div>
          {testing && <ScriptTester script={s} kind={kind} onClose={() => setTesting(false)} />}
        </>
      ) : <>
      <div className="row between">
        <div><strong>{title}</strong><div className="small muted">{help}</div></div>
        <div className="row">
          <select value="" onChange={e => e.target.value && onChange({ ...s, code: snippets[e.target.value] })} aria-label="Insert example">
            <option value="">Insert example…</option>
            {Object.keys(snippets).map(k => <option key={k}>{k}</option>)}
          </select>
          <select value={s.language} onChange={e => onChange({ ...s, language: e.target.value })} aria-label="Language">
            <option value="javascript">JavaScript</option>
            <option value="mirth">Mirth-style JavaScript (msg as XML)</option>
            {canCs && <option value="csharp">C#</option>}
          </select>
        </div>
      </div>
      {s.language === 'mirth' && (
        <div className="row small" style={{ margin: '6px 0' }}>
          <span className="muted">msg is read as</span>
          <select value={s.inType || 'raw'} onChange={e => onChange({ ...s, inType: e.target.value })} aria-label="Incoming data type">{DATA_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <span className="muted">and written back as</span>
          <select value={s.outType || s.inType || 'raw'} onChange={e => onChange({ ...s, outType: e.target.value })} aria-label="Outgoing data type">{DATA_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </div>
      )}
      <textarea className="code" rows={7} spellCheck={false} value={s.code} placeholder="Leave empty to skip this step"
        onChange={e => onChange(e.target.value.trim() ? { ...s, code: e.target.value } : null)} />
      <div className="row"><button type="button" onClick={() => setTesting(true)} disabled={!s.code.trim()}>Test with sample data</button></div>
      {testing && <ScriptTester script={s} kind={kind} onClose={() => setTesting(false)} />}
      </>}
    </div>
  )
}

function ScriptTester({ script, kind, onClose }: { script: Script; kind: 'filter' | 'transform'; onClose: () => void }) {
  const [input, setInput] = useState('ISA*00*...~ST*810*0001~')
  const [filename, setFilename] = useState('sample.edi')
  const [result, setResult] = useState<{ ok: boolean; output?: string; passed?: boolean; error?: string; logs?: string[]; channelMap?: Record<string, unknown> } | null>(null)
  const [error, setError] = useState<string | null>(null)
  async function run() {
    setError(null); setResult(null)
    try {
      setResult(await api('/api/scripts/test', { body: { language: script.language, kind, code: script.code, input, sourceMap: { filename }, inType: script.inType, rules: script.rules ?? null } }))
    } catch (e) { setError((e as Error).message) }
  }
  return (
    <Modal title="Test script" onClose={onClose} wide>
      <div className="grid2">
        <div className="stack">
          <Field label="Sample message"><textarea className="code" rows={12} value={input} onChange={e => setInput(e.target.value)} /></Field>
          <Field label="Sample file name"><input value={filename} onChange={e => setFilename(e.target.value)} /></Field>
          <button className="primary" onClick={run}>Run</button>
        </div>
        <div className="stack">
          <ErrorText error={error} />
          {result && !result.ok && <div className="error">{result.error}</div>}
          {result?.ok && kind === 'filter' && <div>{result.passed ? <Badge status="SENT" /> : <Badge status="FILTERED" />} {result.passed ? 'Message passes the filter' : 'Message would be filtered out'}</div>}
          {result?.ok && kind === 'transform' && <Field label="Result"><textarea className="code" rows={12} readOnly value={result.output ?? ''} /></Field>}
          {result?.logs && result.logs.length > 0 && <Field label="Log"><pre className="log">{result.logs.join('\n')}</pre></Field>}
          {result?.channelMap && Object.keys(result.channelMap).length > 0 && <Field label="Values stored in channelMap"><pre className="log">{JSON.stringify(result.channelMap, null, 2)}</pre></Field>}
        </div>
      </div>
    </Modal>
  )
}

/** Mirth attachment handler: large parts (Base64 PDFs, images) are stored apart from the message and put back when sending. */
function AttachmentCard({ value, onChange }: { value?: AttachmentOptions | null; onChange: (a: AttachmentOptions | null) => void }) {
  const a: AttachmentOptions = value ?? { mode: 'none', pattern: '', mimeType: 'application/pdf', minLength: 1024 }
  const set = (p: Partial<AttachmentOptions>) => { const n = { ...a, ...p }; onChange(n.mode === 'none' ? null : n) }
  return (
    <div className="card stack" data-testid="attachment-card">
      <strong>Attachments</strong>
      <p className="small muted">Keeps big embedded files (PDF reports, images) out of the message, so messages stay small and readable. The message keeps a placeholder; the file can be opened from the message, and destinations get it back when sending.</p>
      <div className="grid2">
        <Field label="Take out">
          <select value={a.mode} onChange={e => set({ mode: e.target.value as AttachmentOptions['mode'] })} aria-label="Attachment mode">
            <option value="none">Nothing (off)</option>
            <option value="hl7">HL7: the data of OBX segments of type ED or RP</option>
            <option value="regex">What a pattern finds</option>
            <option value="entire">The whole message (for example a PDF file)</option>
          </select>
        </Field>
        {a.mode !== 'none' && <Field label="Only when larger than (characters)"><input type="number" min={0} value={a.minLength} onChange={e => set({ minLength: Number(e.target.value) })} /></Field>}
        {a.mode === 'regex' && <Field label="Pattern" help="The first group is taken out, or the whole match when there is no group. Example: <Document>([^<]+)</Document>"><input value={a.pattern} onChange={e => set({ pattern: e.target.value })} /></Field>}
        {a.mode !== 'none' && <Field label="File type" help="HL7 OBX segments say their own type."><select value={a.mimeType} onChange={e => set({ mimeType: e.target.value })}>
          {['application/pdf', 'image/png', 'image/jpeg', 'text/plain', 'application/octet-stream'].map(m => <option key={m}>{m}</option>)}</select></Field>}
      </div>
    </div>
  )
}

/** Vendor profile: the configured path (canonical invoice, routines, check). Only approved profiles run. */
function ProfileCard({ value, onChange }: { value?: { profileId: string; enabled: boolean } | null; onChange: (r: { profileId: string; enabled: boolean } | null) => void }) {
  const list = useAsync(() => api<{ id: string; name: string; vendor: string; status: string; approvedVersion?: number | null }[]>('/api/profiles'), [])
  const chosen = list.data?.find(p => p.id === value?.profileId)
  return (
    <div className="card stack" data-testid="profile-card">
      <strong>Vendor profile</strong>
      <Field label="Read the vendor's documents with" help={chosen && !chosen.approvedVersion ? 'This profile has no approved version yet, so messages would be held. Have a second person approve it.' : 'Maps the file to the canonical invoice, runs the profile\'s routines and holds anything that does not tie out, with a reason code. Leave empty to not use a profile.'}>
        <select value={value?.profileId ?? ''} onChange={e => onChange(e.target.value ? { profileId: e.target.value, enabled: true } : null)} aria-label="Vendor profile">
          <option value="">No profile</option>
          {(list.data ?? []).map(p => <option key={p.id} value={p.id}>{p.name} ({p.vendor}){p.approvedVersion ? `, v${p.approvedVersion}` : ', not approved'}</option>)}
        </select>
      </Field>
      {value && <p className="small muted"><a href={`/profiles/${value.profileId}`}>Open the profile</a></p>}
    </div>
  )
}

/** OnCare invoice rule: reads vendor invoices the way OnCare does. Runs before the mapping, so a mapping can reshape the OnCare invoice JSON. */
function InvoiceRuleCard({ value, onChange }: { value?: InvoiceRuleRef | null; onChange: (r: InvoiceRuleRef | null) => void }) {
  const rules = useAsync(() => api<InvoiceRuleInfo[]>('/api/invoice-rules'), [])
  const on = !!value?.enabled
  const r: InvoiceRuleRef = value ?? { enabled: true, rule: 'InvoiceEdi810Discount', customerId: 0, vendorName: '', allowedVariance: 0.01, whenNotBalanced: 'error' }
  const set = (p: Partial<InvoiceRuleRef>) => onChange({ ...r, ...p })
  const info = rules.data?.find(x => x.key === r.rule)
  const families = [...new Set((rules.data ?? []).map(x => x.family))]
  return (
    <div className="card stack" data-testid="invoice-rule-card">
      <strong>OnCare invoice rule</strong>
      <label className="check"><input type="checkbox" checked={on} onChange={e => onChange(e.target.checked ? { ...r, enabled: true } : null)} /> Messages are vendor invoices: read them the way OnCare does (lines, tax, freight, discounts) and check that they balance</label>
      {on && <>
        <div className="grid2">
          <Field label="Rule" help={info ? `${info.whatItDoes} ${info.whenToUse}` : r.rule === 'auto' ? 'Every file is checked against all rules and the best fitting one is used. Choosing a fixed rule is safer.' : null}>
            <select value={r.rule} onChange={e => set({ rule: e.target.value })} aria-label="Invoice rule">
              <option value="auto">Pick the best rule for each file (automatic)</option>
              {families.map(f => <optgroup key={f} label={f}>{rules.data!.filter(x => x.family === f).map(x => <option key={x.key} value={x.key}>{x.title}</option>)}</optgroup>)}
            </select>
          </Field>
          <Field label="If an invoice does not balance">
            <select value={r.whenNotBalanced} onChange={e => set({ whenNotBalanced: e.target.value as 'error' | 'flag' })}>
              <option value="error">Stop it and show the reason (recommended)</option>
              <option value="flag">Send it on and mark it</option>
            </select>
          </Field>
          <Field label="Vendor name" help="Filled into invoices that do not carry one."><input value={r.vendorName} onChange={e => set({ vendorName: e.target.value })} /></Field>
          <Field label="OnCare customer ID"><input type="number" min={0} value={r.customerId || ''} onChange={e => set({ customerId: Number(e.target.value) || 0 })} /></Field>
          <Field label="Allowed tax difference" help="Tax differences up to this amount are reconciled the OnCare way."><input type="number" step="0.01" min={0} value={r.allowedVariance} onChange={e => set({ allowedVariance: Number(e.target.value) })} /></Field>
        </div>
        <p className="small muted">Not sure which rule? Use <a href="/invoices">Invoice setup</a>: upload one of the vendor&apos;s invoices and it shows which rule balances.</p>
      </>}
    </div>
  )
}

function MappingPicker({ label, value, list, onChange }: { label: string; value?: MappingRef | null; list: MappingSummary[]; onChange: (m: MappingRef | null) => void }) {
  const published = list.filter(m => m.publishedRevision != null)
  const missing = value && !published.some(m => m.id === value.mappingId)
  return (
    <Field label={label} help={missing ? 'This mapping is not published, so the channel cannot be started.' : 'Only published mappings are listed. Publish one in the Mapping Studio first.'}>
      <select value={value?.mappingId ?? ''} onChange={e => onChange(e.target.value ? { mappingId: e.target.value, enabled: true } : null)}>
        <option value="">None</option>
        {missing && <option value={value.mappingId}>(unpublished mapping)</option>}
        {published.map(m => <option key={m.id} value={m.id}>{m.name} (v{m.publishedRevision}, {m.sourceFormat} to {m.targetFormat})</option>)}
      </select>
    </Field>
  )
}

type Tab = 'general' | 'source' | 'steps' | 'destinations' | 'lifecycle' | 'reliability' | 'metadata' | 'access' | 'history' | 'debug' | 'debug'

interface UserLite { id: string; email: string; displayName: string; role: string }

/** Who may see and change this channel. Empty list = everyone their role allows. */
function AccessPanel({ channelId }: { channelId: string }) {
  const users = useAsync(() => api<UserLite[]>('/api/users'), [])
  const current = useAsync(() => api<{ restricted: boolean; entries: { userId: string; level: string }[] }>(`/api/channels/${channelId}/access`), [channelId])
  const [levels, setLevels] = useState<Record<string, string> | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const value = levels ?? Object.fromEntries((current.data?.entries ?? []).map(e => [e.userId, e.level]))
  async function save() {
    setErr(null); setMsg(null)
    try {
      const entries = Object.entries(value).filter(([, l]) => l !== 'none').map(([userId, level]) => ({ userId, level }))
      await api(`/api/channels/${channelId}/access`, { method: 'PUT', body: { entries } })
      toast.success(entries.length ? 'Access list saved. Only these people (and administrators) can see this channel.' : 'Access list cleared. Everyone their role allows can see this channel.')
      setLevels(null); current.reload()
    } catch (e) { setErr((e as Error).message) }
  }
  return (
    <div className="card stack">
      <p className="muted">By default everyone can see this channel according to their role. Choose people below to restrict it: only they, and administrators, will see it. Use this for channels with payroll, patient or other sensitive data.</p>
      <ErrorText error={err ?? current.error ?? users.error} />
      {msg && <div className="notice">{msg}</div>}
      <table>
        <thead><tr><th>Person</th><th>Role</th><th>Access</th></tr></thead>
        <tbody>
          {(users.data ?? []).filter(u => u.role !== 'TenantAdmin' && u.role !== 'SuperAdmin').map(u => (
            <tr key={u.id}><td>{u.displayName || u.email}<div className="small muted">{u.email}</div></td><td>{u.role}</td>
              <td><select value={value[u.id] ?? 'none'} onChange={e => setLevels({ ...value, [u.id]: e.target.value })} aria-label={`Access for ${u.email}`}>
                <option value="none">No access (when restricted)</option><option value="view">Can view</option><option value="edit">Can view and change</option></select></td></tr>
          ))}
        </tbody>
      </table>
      <div><button className="primary" onClick={save}>Save access list</button></div>
    </div>
  )
}

export function ChannelEditor() {
  const { id } = useParams()
  const isNew = !id || id === 'new'
  const nav = useNavigate()
  const { can, me } = useAuth()
  const editable = can('Editor')
  const catalog = useAsync(() => api<ConnectorDef[]>('/api/connectors'), [])
  const mappings = useAsync(() => api<MappingSummary[]>('/api/mappings'), [])
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [config, setConfig] = useState<ChannelConfig>(emptyConfig())
  const [state, setState] = useState<Channel['state'] | null>(null)
  const [revision, setRevision] = useState(0)
  const [tab, setTab] = useState<Tab>('general')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(isNew)
  const [dirty, setDirty] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [sendingOwn, setSendingOwn] = useState(false)
  const guides = useAsync(() => api<GuideSummary[]>('/api/x12/guides'), [])

  useEffect(() => {
    if (isNew) return
    api<Channel>(`/api/channels/${id}`).then(c => {
      setName(c.name); setDescription(c.description); setConfig(c.config!); setState(c.state); setRevision(c.revision); setLoaded(true)
    }).catch(e => setError(e.message))
  }, [id, isNew])

  const edit = (fn: (c: ChannelConfig) => ChannelConfig) => { setConfig(fn); setDirty(true) }

  async function save() {
    setError(null); setNotice(null)
    try {
      if (isNew) {
        const c = await api<Channel>('/api/channels', { body: { name, description, config } })
        nav(`/channels/${c.id}`, { replace: true })
      } else {
        const r = await api<{ channel: Channel; deployError?: string }>(`/api/channels/${id}`, { method: 'PUT', body: { name, description, config } })
        setRevision(r.channel.revision); setState(r.channel.state); setConfig(r.channel.config!); setDirty(false)
        setNotice(r.deployError ? `Saved, but redeploy failed: ${r.deployError}` : 'Saved.')
      }
    } catch (e) { setError(e instanceof ApiError ? e.message : String(e)) }
  }

  async function toggle() {
    setError(null)
    try {
      const what = state?.state === 'DEPLOYED' ? 'undeploy' : 'deploy'
      const r = await api<Channel['state'] & { startedFirst?: string[] }>(`/api/channels/${id}/${what}`, { method: 'POST' })
      setState(r)
      if (r.startedFirst?.length) setNotice(`Started first, because this channel depends on them: ${r.startedFirst.join(', ')}.`)
    } catch (e) { setError((e as Error).message) }
  }

  async function exportChannel() {
    try {
      const res = await fetch(`/api/channels/${id}/export`, { headers: authHeaders() })
      if (!res.ok) throw new Error('Export failed.')
      const url = URL.createObjectURL(await res.blob())
      const a = document.createElement('a'); a.href = url; a.download = `${name.replace(/[^A-Za-z0-9_-]/g, '_')}.channel.json`; a.click()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
      setNotice('Exported. Passwords and keys are not in the file; enter them again after importing.')
    } catch (e) { setError((e as Error).message) }
  }

  async function remove() {
    if (!confirm(`Delete channel "${name}" and all of its messages? This cannot be undone.`)) return
    try { await api(`/api/channels/${id}`, { method: 'DELETE' }); nav('/channels') } catch (e) { setError((e as Error).message) }
  }

  if (!loaded || !catalog.data) return error ? <div className="error">{error}</div> : <p className="muted">Loading…</p>
  const defs = catalog.data
  const canCs = me?.role === 'SuperAdmin'
  const tabs: [Tab, string][] = [['general', 'General'], ['source', 'Source'], ['steps', 'Filter & transform'], ['destinations', 'Destinations'], ['lifecycle', 'Start, stop & after'], ['reliability', 'Retries & pruning'], ['metadata', 'Metadata'], ...(!isNew && editable ? [['debug', 'Debug'] as [Tab, string]] : []), ...(!isNew ? [['history', 'History'] as [Tab, string]] : []), ...(can('Admin') && !isNew ? [['access', 'Access'] as [Tab, string]] : [])]

  return (
    <>
      <div className="row between">
        <h2>{isNew ? 'New channel' : name} {state && <Badge status={state.state} />}</h2>
        <div className="row">
          {!isNew && editable && state?.state === 'DEPLOYED' && <button onClick={async () => { try { await api(`/api/channels/${id}/run-now`, { method: 'POST', body: {} }); setNotice('Checking for new data now.') } catch (e) { setError((e as Error).message) } }}>Check for data now</button>}
          {!isNew && editable && state?.state === 'DEPLOYED' && <button className="primary" onClick={() => setSendingOwn(true)} title="Paste or upload your own message and process it through this channel" data-testid="editor-send">Send message</button>}
          {!isNew && editable && state?.state === 'DEPLOYED' && <button onClick={() => setGenerating(true)}>Send test messages</button>}
          {!isNew && <button onClick={exportChannel}>Export</button>}
          {!isNew && editable && <button onClick={toggle}>{state?.state === 'DEPLOYED' ? 'Stop' : 'Start'}</button>}
          {editable && <button className="primary" onClick={save} disabled={!name.trim() || (!isNew && !dirty && !name)}>Save{dirty ? ' *' : ''}</button>}
          {!isNew && can('Admin') && <button className="danger" onClick={remove}>Delete</button>}
        </div>
      </div>
      {state?.error && <div className="error">Last deploy failed: {state.error}</div>}
      <ErrorText error={error} />
      {notice && <div className="notice">{notice}</div>}
      <div className="tabs">{tabs.map(([k, l]) => <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
      <fieldset disabled={!editable} className="plain">
        {tab === 'general' && (
          <div className="stack card">
            <Field label="Channel name *"><input value={name} onChange={e => { setName(e.target.value); setDirty(true) }} maxLength={100} /></Field>
            <Field label="Description"><textarea rows={3} value={description} onChange={e => { setDescription(e.target.value); setDirty(true) }} /></Field>
            <DependsOnField value={config.dependsOn ?? []} self={name} onChange={v => edit(c => ({ ...c, dependsOn: v }))} />
            {!isNew && <p className="small muted">Revision {revision}. Every save keeps a copy of the previous settings (History tab).</p>}
          </div>
        )}
        {tab === 'metadata' && <MetadataColumns value={config.metadata ?? []} onChange={v => edit(c => ({ ...c, metadata: v }))} />}
        {tab === 'source' && (
          <div className="card"><h3>Where does the data come from?</h3>
            <ConnectorForm defs={defs} role="source" value={config.source} channelId={isNew ? undefined : id} destNames={config.destinations.map(d => d.name ?? '').filter(Boolean)} onChange={s => edit(c => ({ ...c, source: s }))} />
            {config.source.type === 'http' && !isNew && <p className="small muted">Send data with <code>POST /ingest/{id}</code> and the header <code>X-Api-Key</code>.</p>}
            {config.source.type === 'soap' && !isNew && <p className="small muted">SOAP clients call <code>POST /ws/{id}</code>. The WSDL is at <code>/ws/{id}?wsdl</code>.</p>}
            {config.source.type === 'script' && <div style={{ marginTop: 12 }}><ScriptEditor title="Reader script" help="Runs on the schedule above. Return a string for one message, an array for several, or nothing when there is no data. DatabaseConnectionFactory, HTTP calls and configurationMap are available." kind="transform" snippets={READER_SNIPPETS} canCs={false}
              value={config.sourceScript ?? { language: 'mirth', code: '', enabled: true, inType: 'raw' }} onChange={s => edit(c => ({ ...c, sourceScript: s }))} /></div>}
          </div>
        )}
        {tab === 'steps' && (
          <div className="stack">
            <div className="card stack">
              <strong>X12 EDI handling</strong>
              <label className="check"><input type="checkbox" checked={!!config.x12?.enabled} onChange={e => edit(c => ({ ...c, x12: { enabled: e.target.checked, ackKind: c.x12?.ackKind ?? '997', rejectInvalid: c.x12?.rejectInvalid ?? true } }))} /> Incoming messages are X12 files: check them and prepare an acknowledgment</label>
              {config.x12?.enabled && <div className="grid2">
                <Field label="Acknowledgment"><select value={config.x12.ackKind} onChange={e => edit(c => ({ ...c, x12: { ...c.x12!, ackKind: e.target.value } }))}><option value="auto">Automatic (999 for HIPAA 5010 files, else 997)</option><option value="997">997 Functional acknowledgment</option><option value="999">999 Implementation acknowledgment</option><option value="none">None (check only)</option></select></Field>
            <Field label="Implementation guide" help="Checks loops, qualifiers, code values and situational rules of the guide, and reports them in the 999 (IK3/IK4). None = base X12 checks only.">
              <select value={config.x12.guide ?? ''} onChange={e => edit(c => ({ ...c, x12: { ...c.x12!, guide: e.target.value } }))} aria-label="Implementation guide" data-testid="x12-guide">
                <option value="">None (base X12 checks)</option>
                <option value="auto">Automatic (from ST03 / GS08)</option>
                {(guides.data ?? []).filter(g => g.status === 'active').filter((g, i, a) => a.findIndex(x => x.guide === g.guide) === i).map(g => <option key={g.guide} value={g.guide}>{g.guide} · {a(g, guides.data ?? [])}</option>)}
              </select>
            </Field>
                <label className="check"><input type="checkbox" checked={config.x12.rejectInvalid} onChange={e => edit(c => ({ ...c, x12: { ...c.x12!, rejectInvalid: e.target.checked } }))} /> Stop files that have errors (and send a rejecting acknowledgment)</label>
              </div>}
              {config.x12?.enabled && <p className="small muted">On the Destinations tab, tick &quot;Sends the acknowledgment&quot; on the destination that should receive the 997/999 (usually back to the partner).</p>}
            </div>
            <AttachmentCard value={config.attachments} onChange={a => edit(c => ({ ...c, attachments: a }))} />
            <ProfileCard value={config.profile} onChange={r => edit(c => ({ ...c, profile: r }))} />
            <InvoiceRuleCard value={config.invoiceRule} onChange={r => edit(c => ({ ...c, invoiceRule: r }))} />
            <div className="card"><MappingPicker label="Mapping (converts the message)" value={config.mapping} list={mappings.data ?? []} onChange={m => edit(c => ({ ...c, mapping: m }))} /></div>
            <ScriptEditor title="Preprocessor" help="Runs first on the raw message." kind="transform" snippets={SNIPPETS} canCs={canCs}
              value={config.preprocessor} onChange={s => edit(c => ({ ...c, preprocessor: s }))} />
            <ScriptEditor title="Filter" help="Return true to continue, false to drop the message." kind="filter" snippets={FILTER_SNIPPETS} canCs={canCs}
              value={config.filter} onChange={s => edit(c => ({ ...c, filter: s }))} />
            <ScriptEditor title="Transformer" help="Return the new message. Use channelMap.put(key, value) to pass values to destinations." kind="transform" snippets={SNIPPETS} canCs={canCs}
              value={config.transformer} onChange={s => edit(c => ({ ...c, transformer: s }))} />
          </div>
        )}
        {tab === 'destinations' && (
          <div className="stack">
            {config.destinations.map((d, i) => {
              const upd = (nd: Connector) => edit(c => ({ ...c, destinations: c.destinations.map((x, j) => (j === i ? nd : x)) }))
              return (
                <div className="card" key={i}>
                  <div className="row between">
                    <Field label="Destination name *"><input value={d.name ?? ''} onChange={e => upd({ ...d, name: e.target.value })} /></Field>
                    <div className="row">
                      <label className="check"><input type="checkbox" checked={d.enabled !== false} onChange={e => upd({ ...d, enabled: e.target.checked })} /> Enabled</label>
                      {config.destinations.length > 1 && <button className="danger" onClick={() => edit(c => ({ ...c, destinations: c.destinations.filter((_, j) => j !== i) }))}>Remove</button>}
                    </div>
                  </div>
                  <ConnectorForm defs={defs} role="destination" value={d} channelId={isNew ? undefined : id} name={d.name} onChange={upd} />
                  {config.x12?.enabled && config.x12.ackKind !== 'none' && <label className="check"><input type="checkbox" checked={!!d.sendsAck} onChange={e => upd({ ...d, sendsAck: e.target.checked })} /> Sends the acknowledgment (997/999) instead of the message</label>}
                  {i > 0 && <label className="check" data-testid="wait-previous"><input type="checkbox" checked={!!d.waitForPrevious} onChange={e => upd({ ...d, waitForPrevious: e.target.checked })} /> Wait for the destinations above to be delivered first <span className="small muted">(if one of them fails for good, this one is not sent)</span></label>}
                  {!d.sendsAck && <MappingPicker label="Convert with a mapping before sending (optional)" value={d.mapping} list={mappings.data ?? []} onChange={m => upd({ ...d, mapping: m })} />}
                  <ScriptEditor title="Destination filter" help="Optional. Return false to skip this destination." kind="filter" snippets={FILTER_SNIPPETS} canCs={canCs}
                    value={d.filter} onChange={s => upd({ ...d, filter: s })} />
                  <ScriptEditor title="Destination transformer" help="Optional. Change the message only for this destination." kind="transform" snippets={SNIPPETS} canCs={canCs}
                    value={d.transformer} onChange={s => upd({ ...d, transformer: s })} />
                  {RESPONDS.has(d.type) && <ScriptEditor title="Response transformer" help="Optional. msg is what the other system answered (HTTP body, SOAP reply, HL7 ACK, FHIR result). Return what should be kept, and what the caller gets when the source replies with this destination. An error here makes the delivery fail and retry." kind="transform" snippets={RESPONSE_SNIPPETS} canCs={canCs}
                    value={d.responseTransformer} onChange={s => upd({ ...d, responseTransformer: s })} />}
                  {config.attachments && config.attachments.mode !== 'none' && <label className="check"><input type="checkbox" checked={d.reattach !== false} onChange={e => upd({ ...d, reattach: e.target.checked })} /> Put the attachments back into the message before sending <span className="small muted">(off: the destination gets the ${'{'}ATTACH:…{'}'} placeholders)</span></label>}
                </div>
              )
            })}
            <button onClick={() => edit(c => ({ ...c, destinations: [...c.destinations, { name: `Destination ${c.destinations.length + 1}`, type: 'file', enabled: true, settings: { directory: 'outbox' } }] }))}>Add destination</button>
          </div>
        )}
        {tab === 'lifecycle' && (
          <div className="stack">
            <p className="muted small">These run outside the normal message flow, like Mirth's deploy, undeploy and postprocessor scripts. Values set with globalMap.put(...) when the channel starts are available to every message.</p>
            <ScriptEditor title="When the channel starts" help="Runs once each time the channel starts. If it fails, the channel does not start." kind="transform" snippets={{}} canCs={false}
              value={config.deployScript} onChange={s => edit(c => ({ ...c, deployScript: s }))} />
            <ScriptEditor title="When the channel stops" help="Runs once when the channel stops. A failure is logged." kind="transform" snippets={{}} canCs={false}
              value={config.undeployScript} onChange={s => edit(c => ({ ...c, undeployScript: s }))} />
            <ScriptEditor title="After each message" help="Runs after the message is processed and its deliveries are queued (not after they are delivered). A failure is logged and does not fail the message." kind="transform" snippets={{}} canCs={false}
              value={config.postprocessor} onChange={s => edit(c => ({ ...c, postprocessor: s }))} />
          </div>
        )}
        {tab === 'reliability' && (
          <div className="card stack">
            <p className="muted">If a destination is down, the message is kept and sent again, waiting longer each time (up to 15 minutes).</p>
            <Field label="Maximum retries"><input type="number" min={0} max={100} value={config.maxRetries} onChange={e => edit(c => ({ ...c, maxRetries: Number(e.target.value) }))} /></Field>
            <Field label="First wait (seconds)"><input type="number" min={1} max={3600} value={config.retryBackoffSeconds} onChange={e => edit(c => ({ ...c, retryBackoffSeconds: Number(e.target.value) }))} /></Field>
            <h3>Data pruning</h3>
            <p className="muted small">Finished messages (sent, filtered, processed or failed) are removed after a while to keep the database small. Messages still waiting to be delivered are never removed.</p>
            <div className="grid2">
              <Field label="Keep messages" help="Server setting = the default for all channels.">
                <select data-testid="retention-mode" value={config.retentionDays == null ? "server" : config.retentionDays === 0 ? "forever" : "days"}
                  onChange={e => edit(c => ({ ...c, retentionDays: e.target.value === "server" ? null : e.target.value === "forever" ? 0 : (c.retentionDays || 30) }))}>
                  <option value="server">Server setting</option><option value="days">For a number of days</option><option value="forever">Forever (never remove)</option>
                </select>
              </Field>
              {config.retentionDays != null && config.retentionDays > 0 &&
                <Field label="Days to keep messages"><input data-testid="retention-days" type="number" min={1} max={3650} value={config.retentionDays} onChange={e => edit(c => ({ ...c, retentionDays: Math.max(1, Number(e.target.value)) }))} /></Field>}
              <Field label="Remove message content after (days)" help="Only the status and delivery history stay. Empty = keep the content as long as the message. Useful for patient data.">
                <input data-testid="content-days" type="number" min={0} max={3650} value={config.contentRetentionDays ?? ""} placeholder="keep" onChange={e => edit(c => ({ ...c, contentRetentionDays: e.target.value === "" || Number(e.target.value) === 0 ? null : Number(e.target.value) }))} />
              </Field>
              <Field label="Archive before removing">
                <select value={config.archiveBeforePrune == null ? "server" : config.archiveBeforePrune ? "yes" : "no"} onChange={e => edit(c => ({ ...c, archiveBeforePrune: e.target.value === "server" ? null : e.target.value === "yes" }))}>
                  <option value="server">Server setting</option><option value="yes">Yes, keep a compressed copy</option><option value="no">No</option>
                </select>
              </Field>
            </div>
          </div>
        )}
      </fieldset>
      {tab === 'debug' && !isNew && editable && <ChannelDebugger channelId={id!} dirty={dirty} />}
      {tab === 'access' && !isNew && <AccessPanel channelId={id!} />}
      {tab === 'history' && !isNew && <ChannelHistory channelId={id!} current={config} canEdit={editable && !dirty} onReverted={() => location.reload()} />}
      {generating && <GenerateModal channelId={id!} onClose={() => setGenerating(false)} />}
      {sendingOwn && <SendMessageModal channelId={id!} channelName={name} onClose={() => setSendingOwn(false)} onOpen={(mid, ch) => nav(`/message-browser?channelId=${ch}&open=${mid}`)} />}
    </>
  )
}

/** Mirth channel dependencies: channels that must run before this one starts (they are started first). */
function DependsOnField({ value, self, onChange }: { value: string[]; self: string; onChange: (v: string[]) => void }) {
  const list = useAsync(() => api<Channel[]>('/api/channels'), [])
  const others = (list.data ?? []).filter(c => c.name !== self)
  const [pick, setPick] = useState('')
  return (
    <Field label="Depends on" help="These channels are started first when this one starts, and in that order after a server restart. Typical use: a Channel Reader that this channel writes to.">
      <div className="stack" data-testid="depends-on">
        <div className="row">{value.length === 0 ? <span className="small muted">No dependencies.</span> : value.map(n => <span key={n} className="chip">{n} <button className="sm" aria-label={`Remove ${n}`} onClick={() => onChange(value.filter(x => x !== n))}>×</button></span>)}</div>
        <div className="row">
          <select value={pick} onChange={e => setPick(e.target.value)} aria-label="Channel to depend on"><option value="">Add a channel…</option>{others.filter(c => !value.includes(c.name)).map(c => <option key={c.id} value={c.name}>{c.name}</option>)}</select>
          <button className="sm" disabled={!pick} onClick={() => { onChange([...value, pick]); setPick('') }}>Add</button>
        </div>
      </div>
    </Field>
  )
}

const META_KINDS: [MetadataColumn['kind'], string, string][] = [
  ['hl7', 'HL7 field', 'PID.3.1 or MSH.10'], ['x12', 'X12 element', 'BIG02'], ['json', 'JSON path', 'order.lines[0].sku'], ['xml', 'XML path', 'Order/Header/Id or Order/@id'], ['regex', 'Pattern', 'PO-(\\d+) (first group)'],
]

/** Mirth custom metadata columns: values taken from each message, shown and searchable on the Messages page. */
function MetadataColumns({ value, onChange }: { value: MetadataColumn[]; onChange: (v: MetadataColumn[]) => void }) {
  const set = (i: number, p: Partial<MetadataColumn>) => onChange(value.map((x, j) => (j === i ? { ...x, ...p } : x)))
  return (
    <div className="card stack" data-testid="metadata-columns">
      <p className="muted small">Take a value out of every message, for example the patient MRN or the PO number. It shows on the Messages page and you can search for it there.</p>
      {value.length > 0 && <div className="table-scroll"><table className="dense">
        <thead><tr><th>Name</th><th>From</th><th>How</th><th>Path</th><th></th></tr></thead>
        <tbody>{value.map((m, i) => (
          <tr key={i}>
            <td><input value={m.name} onChange={e => set(i, { name: e.target.value.replace(/[^A-Za-z0-9_]/g, '') })} aria-label="Column name" style={{ width: 130 }} /></td>
            <td><select value={m.from} onChange={e => set(i, { from: e.target.value as MetadataColumn['from'] })}><option value="raw">message as received</option><option value="transformed">after the transformer</option></select></td>
            <td><select value={m.kind} onChange={e => set(i, { kind: e.target.value as MetadataColumn['kind'] })} aria-label="Kind">{META_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
            <td><input value={m.path} onChange={e => set(i, { path: e.target.value })} placeholder={META_KINDS.find(k => k[0] === m.kind)?.[2]} aria-label="Path" /></td>
            <td><button className="sm danger" onClick={() => onChange(value.filter((_, j) => j !== i))}>Remove</button></td>
          </tr>))}</tbody>
      </table></div>}
      <div className="row"><button className="sm" disabled={value.length >= 20} onClick={() => onChange([...value, { name: `field${value.length + 1}`, from: 'raw', kind: 'hl7', path: 'PID.3.1' }])}>Add a column</button></div>
    </div>
  )
}

interface ChannelVersion { revision: number; changedBy: string; changedAt: string; config: ChannelConfig }

/** Mirth channel history: every saved revision, what changed, and going back to one. */
function ChannelHistory({ channelId, current, canEdit, onReverted }: { channelId: string; current: ChannelConfig; canEdit: boolean; onReverted: () => void }) {
  const v = useAsync(() => api<ChannelVersion[]>(`/api/channels/${channelId}/versions`), [channelId])
  const [open, setOpen] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const chosen = v.data?.find(x => x.revision === open)
  const changes = chosen ? diffLines(JSON.stringify(chosen.config, null, 2), JSON.stringify(current, null, 2)) : []
  async function revert(rev: number) {
    if (!confirm(`Go back to revision ${rev}? It becomes a new revision; a running channel restarts with it.`)) return
    try { await api(`/api/channels/${channelId}/revert/${rev}`, { method: 'POST' }); toast.success(`Revision ${rev} is back.`); onReverted() } catch (e) { setError((e as Error).message) }
  }
  return (
    <div className="card stack" data-testid="channel-history">
      <ErrorText error={error ?? v.error} />
      {!canEdit && <p className="small muted">Save or discard your changes before going back to a revision.</p>}
      <table className="dense">
        <thead><tr><th>Revision</th><th>Saved by</th><th>When</th><th></th></tr></thead>
        <tbody>{(v.data ?? []).map((x, i) => (
          <tr key={x.revision}><td>{x.revision}{i === 0 ? ' (current)' : ''}</td><td>{x.changedBy}</td><td>{fmt(x.changedAt)}</td>
            <td className="row">{i > 0 && <button className="sm" onClick={() => setOpen(open === x.revision ? null : x.revision)}>{open === x.revision ? 'Hide changes' : 'Compare with now'}</button>}
              {i > 0 && canEdit && <button className="sm" onClick={() => revert(x.revision)}>Go back to this</button>}</td></tr>))}</tbody>
      </table>
      {chosen && <div><p className="small muted">Lines with - are in revision {chosen.revision} only; lines with + are in the current settings. Passwords show as ********.</p>
        <pre className="log diff tall">{changes.filter((c, i, a) => c.t !== ' ' || a[i - 1]?.t !== ' ' || a[i + 1]?.t !== ' ').map((c, i) => <div key={i} className={c.t === '+' ? 'add' : c.t === '-' ? 'del' : ''}>{c.t} {c.s}</div>)}</pre>
        {changes.every(c => c.t === ' ') && <p className="small">No differences.</p>}</div>}
    </div>
  )
}

/** Message generator: made-up test messages sent through the running channel. */
function GenerateModal({ channelId, onClose }: { channelId: string; onClose: () => void }) {
  const [kind, setKind] = useState('hl7-adt')
  const [count, setCount] = useState(5)
  const [template, setTemplate] = useState('PO-{{n}},{{first}} {{last}},{{amount}}')
  const [res, setRes] = useState<{ count: number; results: { messageId: string; status: string; error?: string | null }[]; sample: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function run() {
    setBusy(true); setError(null)
    try { setRes(await api(`/api/channels/${channelId}/generate`, { body: { kind, count, template: kind === 'template' ? template : undefined } })) } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <Modal title="Send test messages" onClose={onClose} wide>
      <div className="stack" data-testid="generate">
        <p className="small muted">Made-up messages with fake names, items and amounts go through this channel like real ones (filter, transformer, destinations). Use it on test channels.</p>
        <div className="grid2">
          <Field label="Kind"><select value={kind} onChange={e => setKind(e.target.value)} aria-label="Message kind">
            <option value="hl7-adt">HL7 ADT^A01 (admission)</option><option value="hl7-orm">HL7 ORM^O01 (order)</option><option value="x12-850">X12 850 purchase order</option>
            <option value="x12-810">X12 810 invoice</option><option value="json-order">JSON order</option><option value="template">My own template</option></select></Field>
          <Field label="How many (1-100)"><input type="number" min={1} max={100} value={count} onChange={e => setCount(Number(e.target.value))} /></Field>
        </div>
        {kind === 'template' && <Field label="Template" help="Tokens: {{n}} {{id}} {{digits:6}} {{first}} {{last}} {{date}} {{datetime}} {{amount}} {{pick:a|b|c}}"><textarea className="code" rows={4} value={template} onChange={e => setTemplate(e.target.value)} /></Field>}
        <ErrorText error={error} />
        <div className="row"><button className="primary" disabled={busy} onClick={run}>{busy ? 'Sending…' : 'Send'}</button><button onClick={onClose}>Close</button></div>
        {res && <div className="stack">
          <div className="verdict ok"><strong>{res.count} sent.</strong> <span>{Object.entries(res.results.reduce<Record<string, number>>((a, r) => ({ ...a, [r.status]: (a[r.status] ?? 0) + 1 }), {})).map(([s, n]) => `${n} ${s.toLowerCase()}`).join(', ')}</span></div>
          <details><summary>First message</summary><pre className="log">{res.sample}</pre></details>
        </div>}
      </div>
    </Modal>
  )
}

/** The titles of the sets one guide covers, for example 270 and 271. */
function a(g: GuideSummary, all: GuideSummary[]) { return all.filter(x => x.guide === g.guide).map(x => x.title).join(' / ') }
