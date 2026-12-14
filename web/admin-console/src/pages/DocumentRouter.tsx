import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { ContentView } from '../components/MessageContent'
import { toast } from '../components/Toast'
import { ErrorText, Field, PageHead, useAsync } from '../ui'
/*
 * Document router: one intake for every file. Each file is recognised by its content (X12 810, 855, 850 ..., EDIFACT, HL7, cXML,
 * JSON, CSV), goes to the channel of its type, is transformed there by one shared Code library function (or a mapping) and is
 * delivered by the channel of the vendor it belongs to. The router is made of ordinary channels, so everything can be changed later.
 */
interface DocType { key: string; name: string }
interface DocInfo { format: string; type: string; key: string; name: string; version: string; sender: string; receiver: string; control: string; types: string[] }
interface PlanDest { name: string; type: string; to: string; when: string }
interface PlanChannel { role: string; name: string; description: string; source: string; transform: string; ack: boolean; destinations: PlanDest[] }
interface PlanResult { errors: string[]; plan: { notes: string[]; channels: PlanChannel[] } | null; libraryExists: boolean; libraryCode: string }
interface RouterList { name: string; channels: { id: string; name: string; role: string; enabled: boolean; state: string }[] }
interface MappingItem { id: string; name: string; publishedRevision: number | null; sourceFormat?: string; targetFormat?: string }

interface RouteRow { key: string; label: string; format: string; mappingId: string }
interface VendorRow { name: string; ids: string; type: 'file' | 'sftp' | 'http'; directory: string; host: string; port: string; username: string; password: string; remoteDirectory: string; url: string }

const FORMATS: [string, string][] = [['json', 'JSON'], ['xml', 'XML'], ['csv', 'CSV (one row per segment)'], ['same', 'Unchanged']]
const ROLE: Record<string, string> = { intake: 'Intake', type: 'Document type', vendor: 'Vendor' }
const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'router'
const newVendor = (): VendorRow => ({ name: '', ids: '', type: 'file', directory: '', host: '', port: '22', username: '', password: '', remoteDirectory: '/', url: '' })

export function DocumentRouter() {
  const { can } = useAuth()
  const routers = useAsync(() => api<RouterList[]>('/api/router'), [])
  const types = useAsync(() => api<{ types: DocType[]; formats: string[] }>('/api/router/types'), [])
  const mappings = useAsync(() => api<MappingItem[]>('/api/mappings'), [])
  const published = (mappings.data ?? []).filter(m => m.publishedRevision)

  const [name, setName] = useState('Supply chain')
  const [sourceType, setSourceType] = useState<'file' | 'sftp' | 'http'>('file')
  const [src, setSrc] = useState({ directory: '', host: '', port: '22', username: '', password: '', remoteDirectory: '/', pattern: '*', apiKey: '' })
  const [format, setFormat] = useState('json')
  const [routes, setRoutes] = useState<RouteRow[]>([
    { key: 'x12:810', label: '810 Invoice', format: '', mappingId: '' },
    { key: 'x12:855', label: '855 PO Acknowledgment', format: '', mappingId: '' },
    { key: 'x12:856', label: '856 Ship Notice', format: '', mappingId: '' },
  ])
  const [vendors, setVendors] = useState<VendorRow[]>([])
  const [defaultVendor, setDefaultVendor] = useState('')
  const [ack, setAck] = useState(true)
  const [plan, setPlan] = useState<PlanResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [showCode, setShowCode] = useState(false)
  const base = `router/${slug(name)}`

  function request() {
    const source = sourceType === 'file'
      ? (src.directory.trim() ? { type: 'file', settings: { directory: src.directory.trim(), pattern: src.pattern || '*', pollSeconds: '5' } } : null)
      : sourceType === 'sftp'
        ? { type: 'sftp', settings: { host: src.host, port: src.port, username: src.username, password: src.password, remoteDirectory: src.remoteDirectory, pattern: src.pattern || '*', pollSeconds: '30' } }
        : { type: 'http', settings: src.apiKey ? { apiKey: src.apiKey } : {} }
    return {
      name: name.trim(), format, acknowledge: ack, defaultVendor, source,
      routes: routes.filter(r => r.key.trim()).map(r => ({ key: r.key.trim(), label: r.label.trim(), format: r.format, mappingId: r.mappingId || null })),
      vendors: vendors.filter(v => v.name.trim()).map(v => ({
        name: v.name.trim(), ids: v.ids.split(/[,\s]+/).map(x => x.trim()).filter(Boolean),
        delivery: v.type === 'file' ? { type: 'file', settings: { directory: v.directory.trim() || `${base}/vendors/${slug(v.name)}` } }
          : v.type === 'sftp' ? { type: 'sftp', settings: { host: v.host, port: v.port, username: v.username, password: v.password, remoteDirectory: v.remoteDirectory } }
            : { type: 'http', settings: { url: v.url, contentType: format === 'xml' ? 'application/xml' : format === 'csv' ? 'text/csv' : 'application/json' } },
      })),
    }
  }

  async function preview() {
    setErr(null); setBusy(true)
    try { setPlan(await api<PlanResult>('/api/router/plan', { body: request() })) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  async function create(deploy: boolean) {
    setErr(null); setBusy(true)
    try {
      const r = await api<{ channels: { name: string; state: string }[]; notes: string[]; deployErrors: string[] }>('/api/router', { body: { router: request(), deploy } })
      if (r.deployErrors.length) setErr('Created, but some channels did not start: ' + r.deployErrors.join(' '))
      else toast.success(`Created ${r.channels.length} channels${deploy ? ' and started them' : ' (switched off)'}.`)
      setPlan(null); routers.reload()
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }

  const setRoute = (i: number, p: Partial<RouteRow>) => setRoutes(rs => rs.map((r, k) => k === i ? { ...r, ...p } : r))
  const setVendor = (i: number, p: Partial<VendorRow>) => setVendors(vs => vs.map((v, k) => k === i ? { ...v, ...p } : v))
  const typeName = (key: string) => (types.data?.types ?? []).find(t => t.key === key)?.name

  return (
    <>
      <PageHead title="Document router" />
      <p className="muted small" style={{ maxWidth: 900 }}>
        One place where every file comes in. Each file is recognised by its content (X12 810, 855, 850, 856 …, EDIFACT, HL7, cXML, JSON or CSV), goes to the channel of its
        document type, is transformed there by one shared script in the Code library (or by a mapping) and is delivered by the channel of its vendor.
        The router is made of ordinary channels, so you can open, test and change each part later.
      </p>

      <RouterOverview data={routers.data} error={routers.error} />

      {can('Editor') && <div className="card" style={{ marginTop: 14 }} data-testid="router-form">
        <h3 style={{ marginTop: 0 }}>New router</h3>
        <div className="grid2">
          <Field label="Name" help="Starts the name of every channel of this router."><input value={name} onChange={e => setName(e.target.value)} maxLength={60} data-testid="router-name" /></Field>
          <Field label="Transform documents to" help="Each document type can choose its own format below.">
            <select value={format} onChange={e => setFormat(e.target.value)} data-testid="router-format">{FORMATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </Field>
        </div>

        <h4>1. Where files come in</h4>
        <div className="row">
          {(['file', 'sftp', 'http'] as const).map(t => <label key={t} className="row" style={{ gap: 4 }}><input type="radio" checked={sourceType === t} onChange={() => setSourceType(t)} />{t === 'file' ? 'Folder' : t === 'sftp' ? 'SFTP server' : 'HTTP (partners post files)'}</label>)}
        </div>
        {sourceType === 'file' && <div className="grid2">
          <Field label="Folder" help={`Relative to your tenant folder. Empty = ${base}/in`}><input value={src.directory} placeholder={`${base}/in`} onChange={e => setSrc({ ...src, directory: e.target.value })} /></Field>
          <Field label="File name pattern"><input value={src.pattern} onChange={e => setSrc({ ...src, pattern: e.target.value })} /></Field>
        </div>}
        {sourceType === 'sftp' && <div className="grid2">
          <Field label="Host"><input value={src.host} onChange={e => setSrc({ ...src, host: e.target.value })} /></Field>
          <Field label="Port"><input value={src.port} onChange={e => setSrc({ ...src, port: e.target.value })} /></Field>
          <Field label="User"><input value={src.username} onChange={e => setSrc({ ...src, username: e.target.value })} autoComplete="off" /></Field>
          <Field label="Password"><input type="password" value={src.password} onChange={e => setSrc({ ...src, password: e.target.value })} autoComplete="new-password" /></Field>
          <Field label="Remote folder"><input value={src.remoteDirectory} onChange={e => setSrc({ ...src, remoteDirectory: e.target.value })} /></Field>
          <Field label="File name pattern"><input value={src.pattern} onChange={e => setSrc({ ...src, pattern: e.target.value })} /></Field>
        </div>}
        {sourceType === 'http' && <Field label="API key (optional)" help="Partners POST each file to /ingest/{intake channel id} with this key in X-Api-Key.">
          <input type="password" value={src.apiKey} onChange={e => setSrc({ ...src, apiKey: e.target.value })} autoComplete="new-password" /></Field>}

        <h4>2. Document types</h4>
        <p className="muted small">Each type gets its own channel. Types that are not listed go to <span className="mono">{base}/unmatched</span>.</p>
        <datalist id="router-types">{(types.data?.types ?? []).map(t => <option key={t.key} value={t.key}>{t.name}</option>)}</datalist>
        <div className="table-scroll">
          <table className="dense" data-testid="router-routes">
            <thead><tr><th>Type</th><th>Label</th><th>Format</th><th>Mapping (optional)</th><th></th></tr></thead>
            <tbody>{routes.map((r, i) => <tr key={i}>
              <td><input list="router-types" value={r.key} onChange={e => setRoute(i, { key: e.target.value })} aria-label="Document type" style={{ width: 170 }} />
                <div className="muted small">{typeName(r.key) ?? ''}</div></td>
              <td><input value={r.label} onChange={e => setRoute(i, { label: e.target.value })} aria-label="Label" maxLength={40} /></td>
              <td><select value={r.format} onChange={e => setRoute(i, { format: e.target.value })} aria-label="Format" disabled={!!r.mappingId}>
                <option value="">Router format</option>{FORMATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></td>
              <td><select value={r.mappingId} onChange={e => setRoute(i, { mappingId: e.target.value })} aria-label="Mapping">
                <option value="">Shared transform</option>{published.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></td>
              <td><button className="sm" onClick={() => setRoutes(rs => rs.filter((_, k) => k !== i))} aria-label="Remove type">Remove</button></td>
            </tr>)}</tbody>
          </table>
        </div>
        <button className="sm" onClick={() => setRoutes(rs => [...rs, { key: '', label: '', format: '', mappingId: '' }])} data-testid="router-add-type">+ Add a type</button>
        <label className="row" style={{ marginTop: 8 }}><input type="checkbox" checked={ack} onChange={e => setAck(e.target.checked)} /> Check X12 files and write the 997/999 to <span className="mono">{base}/acks</span></label>

        <h4>3. Vendors</h4>
        <p className="muted small">A document goes to a vendor when its sender or receiver (ISA06/ISA08, UNB, MSH-4/MSH-6 or cXML identity) is one of the vendor's ids.
          Documents of no vendor go to the default vendor, or to <span className="mono">{base}/no-vendor</span>.</p>
        {vendors.map((v, i) => <div key={i} className="card" style={{ marginBottom: 8 }} data-testid="router-vendor">
          <div className="grid2">
            <Field label="Vendor name"><input value={v.name} onChange={e => setVendor(i, { name: e.target.value })} maxLength={40} /></Field>
            <Field label="Ids" help="Comma separated, for example 5550001234, ACMESUPPLY"><input value={v.ids} onChange={e => setVendor(i, { ids: e.target.value })} /></Field>
            <Field label="Deliver by"><select value={v.type} onChange={e => setVendor(i, { type: e.target.value as VendorRow['type'] })}>
              <option value="file">Folder</option><option value="sftp">SFTP</option><option value="http">HTTP POST</option></select></Field>
            {v.type === 'file' && <Field label="Folder" help={`Empty = ${base}/vendors/${slug(v.name || 'vendor')}`}><input value={v.directory} onChange={e => setVendor(i, { directory: e.target.value })} /></Field>}
            {v.type === 'http' && <Field label="URL"><input value={v.url} onChange={e => setVendor(i, { url: e.target.value })} placeholder="https://" /></Field>}
            {v.type === 'sftp' && <>
              <Field label="Host"><input value={v.host} onChange={e => setVendor(i, { host: e.target.value })} /></Field>
              <Field label="User"><input value={v.username} onChange={e => setVendor(i, { username: e.target.value })} autoComplete="off" /></Field>
              <Field label="Password"><input type="password" value={v.password} onChange={e => setVendor(i, { password: e.target.value })} autoComplete="new-password" /></Field>
              <Field label="Remote folder"><input value={v.remoteDirectory} onChange={e => setVendor(i, { remoteDirectory: e.target.value })} /></Field>
            </>}
          </div>
          <button className="sm" onClick={() => { setVendors(vs => vs.filter((_, k) => k !== i)); if (defaultVendor === v.name) setDefaultVendor('') }}>Remove vendor</button>
        </div>)}
        <div className="row">
          <button className="sm" onClick={() => setVendors(vs => [...vs, newVendor()])} data-testid="router-add-vendor">+ Add a vendor</button>
          {vendors.some(v => v.name.trim()) && <Field label="Default vendor"><select value={defaultVendor} onChange={e => setDefaultVendor(e.target.value)}>
            <option value="">None (folder no-vendor)</option>{vendors.filter(v => v.name.trim()).map(v => <option key={v.name} value={v.name}>{v.name}</option>)}</select></Field>}
        </div>

        <div className="row" style={{ marginTop: 14 }}>
          <button onClick={preview} disabled={busy} data-testid="router-preview">Preview</button>
          <button onClick={() => create(false)} disabled={busy || !plan || plan.errors.length > 0}>Create (switched off)</button>
          <button className="primary" onClick={() => create(true)} disabled={busy || !plan || plan.errors.length > 0} data-testid="router-create">Create and start</button>
          <span className="muted small">Preview first; the buttons to create unlock when the preview has no problems.</span>
        </div>
        <ErrorText error={err} />
        {plan && <PlanView plan={plan} showCode={showCode} setShowCode={setShowCode} />}
      </div>}

      <TryFile routes={routes} format={format} />
    </>
  )
}

function RouterOverview({ data, error }: { data: RouterList[] | null; error: string | null }) {
  return (
    <div className="card" data-testid="router-list">
      <h3 style={{ marginTop: 0 }}>Your routers</h3>
      <ErrorText error={error} />
      {data && data.length === 0 && <p className="muted small">No router yet. Set one up below.</p>}
      {(data ?? []).map(r => <div key={r.name} style={{ marginBottom: 10 }}>
        <strong>{r.name}</strong>
        <div className="row" style={{ marginTop: 6 }}>{r.channels.map(c => <Link key={c.id} to={`/channels/${c.id}`} className="pill" title={`${ROLE[c.role] ?? c.role} channel`}>
          {ROLE[c.role] ?? c.role}: {c.name.slice(r.name.length + 3)} <span className={`pill sm ${c.state === 'DEPLOYED' ? 'good' : c.state === 'ERROR' ? 'bad' : ''}`}>{c.state === 'DEPLOYED' ? 'running' : c.state.toLowerCase()}</span></Link>)}</div>
      </div>)}
    </div>
  )
}

function PlanView({ plan, showCode, setShowCode }: { plan: PlanResult; showCode: boolean; setShowCode: (b: boolean) => void }) {
  return (
    <div style={{ marginTop: 12 }} data-testid="router-plan">
      {plan.errors.length > 0 && <div className="card" style={{ borderColor: 'var(--bad)' }}><strong>Fix these first</strong><ul>{plan.errors.map(e => <li key={e}>{e}</li>)}</ul></div>}
      {plan.plan && <>
        <h4>Channels that will be created</h4>
        <div className="table-scroll"><table className="dense">
          <thead><tr><th>Channel</th><th>Role</th><th>Receives from</th><th>Does</th><th>Sends to</th></tr></thead>
          <tbody>{plan.plan.channels.map(c => <tr key={c.name}>
            <td><strong>{c.name}</strong></td><td>{ROLE[c.role] ?? c.role}</td><td className="small">{c.source}</td>
            <td className="small">{c.transform}{c.ack ? ', X12 check and 997/999' : ''}</td>
            <td className="small">{c.destinations.map(d => <div key={d.name}><span className="mono">{d.to}</span> <span className="muted">when {d.when}</span></div>)}</td>
          </tr>)}</tbody>
        </table></div>
        <ul className="small">{plan.plan.notes.map(n => <li key={n}>{n}</li>)}</ul>
        <p className="small">Shared transform: {plan.libraryExists ? 'the Code library already has it; your version is kept.' : 'it will be added to the Code library.'}{' '}
          <button className="sm" onClick={() => setShowCode(!showCode)}>{showCode ? 'Hide script' : 'Show script'}</button></p>
        {showCode && <pre className="mono small" style={{ maxHeight: 300, overflow: 'auto' }}>{plan.libraryCode}</pre>}
      </>}
    </div>
  )
}

function TryFile({ routes, format }: { routes: RouteRow[]; format: string }) {
  const [text, setText] = useState('')
  const [fileName, setFileName] = useState('')
  const [out, setOut] = useState(format)
  const [res, setRes] = useState<{ info: DocInfo; output: string | null; error: string | null } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const route = useMemo(() => res ? routes.find(r => r.key.trim().toLowerCase() === res.info.key.toLowerCase()) : undefined, [res, routes])
  async function check() {
    setErr(null)
    try { setRes(await api('/api/router/classify', { body: { content: text, format: route?.format || out } })) } catch (e) { setErr((e as Error).message) }
  }
  return (
    <div className="card" style={{ marginTop: 14 }} data-testid="router-try">
      <h3 style={{ marginTop: 0 }}>Try a file</h3>
      <p className="muted small">See what a file is, which channel it would go to, and what the shared transform makes of it. Nothing is sent.</p>
      <div className="row">
        <input type="file" onChange={async e => { const f = e.target.files?.[0]; if (f) { setText(await f.text()); setFileName(f.name) } }} aria-label="Choose a file" />
        <select value={out} onChange={e => setOut(e.target.value)} aria-label="Output format">{FORMATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <button onClick={check} disabled={!text.trim()} data-testid="router-check">Check</button>
      </div>
      <textarea value={text} onChange={e => { setText(e.target.value); setFileName('') }} rows={6} className="mono small" placeholder="…or paste the file here" style={{ width: '100%', marginTop: 8 }} aria-label="File content" />
      <ErrorText error={err} />
      {res && <div style={{ marginTop: 10 }} data-testid="router-result">
        <table className="dense" style={{ maxWidth: 720 }}><tbody>
          <tr><th>Document</th><td><strong>{res.info.name}</strong> <span className="mono small">({res.info.key})</span></td></tr>
          <tr><th>Sender / receiver</th><td className="mono">{res.info.sender || '—'} → {res.info.receiver || '—'}</td></tr>
          <tr><th>Control number</th><td className="mono">{res.info.control || '—'}</td></tr>
          <tr><th>Version</th><td className="mono">{res.info.version || '—'}</td></tr>
          <tr><th>Goes to</th><td>{route ? <span className="pill good">{route.label || route.key}</span> : <span className="pill warn">Unrecognised: no type listed for {res.info.key}</span>}</td></tr>
        </tbody></table>
        <ErrorText error={res.error} />
        {res.output != null && <ContentView text={res.output} name="Transformed" fileName={fileName ? fileName.replace(/\.[^.]*$/, '') + '.' + (route?.format || out) : null} />}
      </div>}
    </div>
  )
}
