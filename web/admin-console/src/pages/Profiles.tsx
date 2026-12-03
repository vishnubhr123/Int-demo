import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import type { ColDef } from 'ag-grid-community'
import { api } from '../api'
import { useAuth } from '../auth'
import { dateCol, linkCol, tagCol, textCol } from '../components/grid/columns'
import { LpGrid } from '../components/grid/LpGrid'
import { Tabs } from '../components/Tabs'
import { toast } from '../components/Toast'
import { ErrorText, Field, Modal, PageHead, fmt, useAsync } from '../ui'

/*
 * Vendor profiles: a vendor is configuration, not code. A profile says which format the vendor sends and which tested
 * routines run, in which order, with which parameters. A second person approves each change; golden files prove parity
 * with the old path before the vendor switches.
 */

interface RoutineParam { key: string; label: string; kind: string; help: string; default?: string | null }
interface RoutineInfo { id: string; name: string; whatItDoes: string; params: RoutineParam[] }
interface Reason { code: string; title: string; whatToDo: string }
export interface Catalog { routines: RoutineInfo[]; formats: string[]; kinds: string[]; reasons: Reason[]; delimitedFields: string[]; oncareSac: Record<string, string>; oncareRules: { key: string; title: string; family: string }[] }
type Params = Record<string, unknown>
interface Step { id: string; params: Params }
interface Definition { vendor: string; document: string; format: string; formatSettings: { taxImpliedDecimals: boolean; shipToQualifiers: string[]; delimiter: string; columns: Record<string, string> }; routines: Step[]; tolerance: number }
interface Version { version: number; author: string; approvedBy: string; approvedAt: string; note: string; definition: Definition }
interface ProfileDetail {
  id: string; name: string; vendor: string; status: string; draftVersion: number; approvedVersion?: number | null; submittedBy?: string | null; reviewNote: string
  updatedBy: string; updatedAt: string; definition: Definition; versions: Version[]; canApprove: boolean
}
interface ProfileRow { id: string; name: string; vendor: string; status: string; draftVersion: number; approvedVersion?: number | null; updatedBy: string; updatedAt: string; format: string }

export const FORMAT_LABELS: Record<string, string> = { 'x12-810': 'EDI X12 810 invoice', 'cxml-invoice': 'cXML invoice', delimited: 'CSV or tab file' }
const STATUS: Record<string, string> = { DRAFT: 'Draft', IN_REVIEW: 'In review', APPROVED: 'Approved' }
const KIND_LABELS: Record<string, string> = { shipping: 'Freight / shipping', tax: 'Tax', discount: 'Discount', deposit: 'Deposit', other: 'Other charge', ignore: 'Ignore (not money)' }

export function Profiles() {
  const nav = useNavigate()
  const { can } = useAuth()
  const list = useAsync(() => api<ProfileRow[]>('/api/profiles'), [])
  const [creating, setCreating] = useState(false)
  const cols = useMemo<ColDef<ProfileRow>[]>(() => [
    linkCol<ProfileRow>({ colId: 'name', headerName: 'Profile', field: 'name', onOpen: r => nav(`/profiles/${r.id}`), sub: r => r.vendor, minWidth: 240 }),
    textCol<ProfileRow>({ colId: 'format', headerName: 'Format', valueGetter: p => FORMAT_LABELS[p.data?.format ?? ''] ?? p.data?.format }),
    tagCol<ProfileRow>({ colId: 'status', headerName: 'Status', valueGetter: p => STATUS[p.data?.status ?? ''] ?? p.data?.status, options: Object.values(STATUS), colors: { Draft: '#6b7a8c', 'In review': '#b26a00', Approved: '#23890b' } }),
    textCol<ProfileRow>({ colId: 'version', headerName: 'Running version', valueGetter: p => (p.data?.approvedVersion ? `v${p.data.approvedVersion}` : 'none'), maxWidth: 160 }),
    textCol<ProfileRow>({ colId: 'by', headerName: 'Changed by', field: 'updatedBy' }),
    dateCol<ProfileRow>({ colId: 'at', headerName: 'Changed', field: 'updatedAt' }),
  ], [nav])
  return (
    <>
      <PageHead title="Vendor profiles">{can('Editor') && <button className="primary" onClick={() => setCreating(true)}>New profile</button>}</PageHead>
      <p className="muted small">A vendor is a profile: the format it sends and an ordered list of tested routines with their settings. No code per vendor. Each change is approved by a second person and proven against real files before it goes live.</p>
      <ErrorText error={list.error} />
      <LpGrid<ProfileRow> columns={cols} rows={list.data ?? []} loading={list.loading} rowId={r => r.id} storageKey="profiles" onRowClick={r => nav(`/profiles/${r.id}`)}
        empty={{ title: 'No vendor profiles yet', text: 'Create one for each vendor and document.' }} />
      {creating && <NewProfile onClose={() => setCreating(false)} onCreated={id => nav(`/profiles/${id}`)} />}
    </>
  )
}

function NewProfile({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState('')
  const [vendor, setVendor] = useState('')
  const [format, setFormat] = useState('x12-810')
  const [error, setError] = useState<string | null>(null)
  async function create() {
    setError(null)
    try { onCreated((await api<{ id: string }>('/api/profiles', { body: { name: name || `${vendor} invoice`, vendor, format } })).id) } catch (e) { setError((e as Error).message) }
  }
  return (
    <Modal title="New vendor profile" onClose={onClose}>
      <div className="stack">
        <ErrorText error={error} />
        <Field label="Vendor *"><input value={vendor} onChange={e => setVendor(e.target.value)} aria-label="Vendor" autoFocus /></Field>
        <Field label="Profile name" help="Leave empty for '<vendor> invoice'."><input value={name} onChange={e => setName(e.target.value)} aria-label="Profile name" /></Field>
        <Field label="The vendor sends"><select value={format} onChange={e => setFormat(e.target.value)} aria-label="Format">{Object.entries(FORMAT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <p className="small muted">The profile starts with the usual routines and OnCare&apos;s charge-code table. Change what this vendor needs.</p>
        <div className="row"><button className="primary" disabled={!vendor.trim()} onClick={create}>Create</button><button onClick={onClose}>Cancel</button></div>
      </div>
    </Modal>
  )
}

// ------------------------------------------------------------------ editor

type Tab = 'setup' | 'routines' | 'try' | 'parity' | 'review'

export function ProfileEditor() {
  const { id } = useParams()
  const { can, me } = useAuth()
  const cat = useAsync(() => api<Catalog>('/api/profiles/catalog'), [])
  const p = useAsync(() => api<ProfileDetail>(`/api/profiles/${id}`), [id])
  const [def, setDef] = useState<Definition | null>(null)
  const [name, setName] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('setup')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const d = def ?? p.data?.definition ?? null
  const dirty = def !== null || name !== null
  const editable = can('Editor')

  async function save() {
    if (!d) return
    setBusy(true); setError(null)
    try { await api(`/api/profiles/${id}`, { method: 'PUT', body: { name: name ?? p.data?.name, definition: d } }); setDef(null); setName(null); toast.success('Draft saved.'); p.reload() }
    catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  async function act(path: string, body: unknown, done: string) {
    setError(null)
    try { await api(`/api/profiles/${id}/${path}`, { body }); toast.success(done); p.reload() } catch (e) { setError((e as Error).message) }
  }
  if (!p.data || !d || !cat.data) return <><PageHead title="Vendor profile" /><ErrorText error={p.error ?? cat.error} /></>
  const pd = p.data
  return (
    <>
      <PageHead title={name ?? pd.name}>
        <span className={`pill ${pd.status === 'APPROVED' ? 'good' : pd.status === 'IN_REVIEW' ? 'warn' : ''}`} data-testid="profile-status">{STATUS[pd.status]}{pd.status === 'APPROVED' ? ` v${pd.approvedVersion}` : ''}</span>
        {editable && <button className="primary" disabled={!dirty || busy} onClick={save}>Save draft{dirty ? ' *' : ''}</button>}
        {editable && pd.status === 'DRAFT' && !dirty && <button onClick={() => act('submit', {}, 'Sent for review. A second person must approve it.')}>Send for review</button>}
      </PageHead>
      <ErrorText error={error} />
      {pd.reviewNote && pd.status === 'DRAFT' && <div className="verdict warn"><strong>Sent back:</strong> <span>{pd.reviewNote}</span></div>}
      {pd.status === 'IN_REVIEW' && <ReviewBar pd={pd} me={me?.email ?? ''} onApprove={note => act('approve', { draftVersion: pd.draftVersion, note }, 'Approved. Channels using this profile now run the new version.')}
        onSendBack={note => act('send-back', { draftVersion: pd.draftVersion, note }, 'Sent back to the author.')} />}
      <Tabs active={tab} onChange={k => setTab(k as Tab)} tabs={[
        { key: 'setup', label: 'Setup' }, { key: 'routines', label: 'Routines', count: d.routines.length }, { key: 'try', label: 'Try a file' },
        { key: 'parity', label: 'Parity & go-live' }, { key: 'review', label: 'History', count: pd.versions.length },
      ]} />
      <fieldset className="plain" disabled={!editable} style={{ marginTop: 12 }}>
        {tab === 'setup' && <Setup d={d} name={name ?? pd.name} onName={setName} onChange={setDef} cat={cat.data} />}
        {tab === 'routines' && <RoutineList d={d} onChange={setDef} cat={cat.data} />}
      </fieldset>
      {tab === 'try' && <TryFile id={id!} dirty={dirty} />}
      {tab === 'parity' && <ParityPanel id={id!} cat={cat.data} />}
      {tab === 'review' && <History pd={pd} />}
    </>
  )
}

function ReviewBar({ pd, me, onApprove, onSendBack }: { pd: ProfileDetail; me: string; onApprove: (note: string) => void; onSendBack: (note: string) => void }) {
  const [note, setNote] = useState('')
  const last = pd.versions[0]?.definition
  const changes = useMemo(() => diffLines(last ? JSON.stringify(last, null, 2) : '', JSON.stringify(pd.definition, null, 2)), [last, pd.definition])
  return (
    <div className="card stack review-bar" data-testid="review-bar">
      <div><strong>In review.</strong> <span className="muted">Sent by {pd.submittedBy}. {pd.canApprove ? 'Check the changes, then approve or send back. You cannot change parameters while approving.' : me && (pd.submittedBy === me || pd.updatedBy === me) ? 'A second person must approve it.' : ''}</span></div>
      <details open={pd.canApprove}>
        <summary>Changes since {last ? `v${pd.versions[0].version}` : 'nothing (first version)'} ({changes.filter(c => c.t !== ' ').length} lines)</summary>
        <pre className="log diff">{changes.filter((c, i, a) => c.t !== ' ' || a[i - 1]?.t !== ' ' || a[i + 1]?.t !== ' ').map((c, i) => <div key={i} className={c.t === '+' ? 'add' : c.t === '-' ? 'del' : ''}>{c.t} {c.s}</div>)}</pre>
      </details>
      {pd.canApprove && <div className="row">
        <input value={note} onChange={e => setNote(e.target.value)} placeholder="Note (required to send back)" aria-label="Review note" style={{ flex: 1, minWidth: 200 }} />
        <button className="primary" onClick={() => onApprove(note)}>Approve</button>
        <button disabled={!note.trim()} onClick={() => onSendBack(note)}>Send back</button>
      </div>}
    </div>
  )
}

/** Small line diff (longest common subsequence) for the review. */
export function diffLines(a: string, b: string): { t: ' ' | '+' | '-'; s: string }[] {
  const x = a ? a.split('\n') : [], y = b.split('\n')
  if (x.length * y.length > 4_000_000) return y.map(s => ({ t: '+', s }))
  const m = Array.from({ length: x.length + 1 }, () => new Int32Array(y.length + 1))
  for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) m[i][j] = x[i] === y[j] ? m[i + 1][j + 1] + 1 : Math.max(m[i + 1][j], m[i][j + 1])
  const out: { t: ' ' | '+' | '-'; s: string }[] = []
  let i = 0, j = 0
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) { out.push({ t: ' ', s: x[i] }); i++; j++ } else if (m[i + 1][j] >= m[i][j + 1]) out.push({ t: '-', s: x[i++] }); else out.push({ t: '+', s: y[j++] })
  }
  while (i < x.length) out.push({ t: '-', s: x[i++] })
  while (j < y.length) out.push({ t: '+', s: y[j++] })
  return out
}

function Setup({ d, name, onName, onChange, cat }: { d: Definition; name: string; onName: (n: string) => void; onChange: (d: Definition) => void; cat: Catalog }) {
  const fs = d.formatSettings
  const setFs = (p: Partial<Definition['formatSettings']>) => onChange({ ...d, formatSettings: { ...fs, ...p } })
  return (
    <div className="card stack">
      <div className="grid2">
        <Field label="Profile name"><input value={name} onChange={e => onName(e.target.value)} aria-label="Profile name" /></Field>
        <Field label="Vendor"><input value={d.vendor} onChange={e => onChange({ ...d, vendor: e.target.value })} aria-label="Vendor" /></Field>
        <Field label="The vendor sends"><select value={d.format} onChange={e => onChange({ ...d, format: e.target.value })} aria-label="Format">{cat.formats.map(f => <option key={f} value={f}>{FORMAT_LABELS[f] ?? f}</option>)}</select></Field>
        <Field label="Totals tie out within" help="Check stage: a bigger difference holds the invoice with reason TOTAL_MISMATCH."><input type="number" step="0.01" min={0} value={d.tolerance} onChange={e => onChange({ ...d, tolerance: Number(e.target.value) })} /></Field>
      </div>
      {d.format === 'x12-810' && <div className="stack">
        <label className="check"><input type="checkbox" checked={fs.taxImpliedDecimals} onChange={e => setFs({ taxImpliedDecimals: e.target.checked })} /> The vendor sends tax (TXI) without a decimal point, for example 800 for 8.00</label>
        <Field label="Ship-to party, in order of preference" help="EDI N1 qualifiers, for example ST, BY, OB."><input value={fs.shipToQualifiers.join(', ')} onChange={e => setFs({ shipToQualifiers: e.target.value.split(',').map(s => s.trim().toUpperCase()).filter(Boolean) })} /></Field>
      </div>}
      {d.format === 'delimited' && <div className="stack">
        <Field label="Separator"><select value={fs.delimiter} onChange={e => setFs({ delimiter: e.target.value })}><option value=",">Comma</option><option value=";">Semicolon</option><option value="tab">Tab</option><option value="|">Pipe</option></select></Field>
        <p className="small muted">Which column of the vendor&apos;s file holds each field. Use the names in the file&apos;s first row. Rows with the same invoice number form one invoice.</p>
        <table className="dense">
          <thead><tr><th>Field</th><th>Column in the file</th></tr></thead>
          <tbody>{cat.delimitedFields.map(f => <tr key={f}><td>{f}</td><td><input value={fs.columns[f] ?? ''} aria-label={`Column for ${f}`} onChange={e => { const c = { ...fs.columns }; if (e.target.value) c[f] = e.target.value; else delete c[f]; setFs({ columns: c }) }} /></td></tr>)}</tbody>
        </table>
      </div>}
    </div>
  )
}

function RoutineList({ d, onChange, cat }: { d: Definition; onChange: (d: Definition) => void; cat: Catalog }) {
  const [adding, setAdding] = useState('')
  const set = (steps: Step[]) => onChange({ ...d, routines: steps })
  const move = (i: number, by: number) => { const s = [...d.routines]; const [x] = s.splice(i, 1); s.splice(i + by, 0, x); set(s) }
  const available = cat.routines.filter(r => r.id === 'r6' || !d.routines.some(s => s.id === r.id))
  return (
    <div className="stack">
      <p className="muted small">Routines run top to bottom on the canonical invoice. After them the Check stage holds anything that does not tie out, with a reason code.</p>
      <div className="routine-flow" aria-hidden><span>Receive</span><span>Map to canonical</span>{d.routines.map((s, i) => <span key={i} className="r">{s.id}</span>)}<span>Check</span><span>Deliver</span></div>
      {d.routines.map((s, i) => {
        const info = cat.routines.find(r => r.id === s.id)
        return (
          <div className="card stack routine" key={`${s.id}-${i}`} data-testid={`routine-${s.id}`}>
            <div className="row between">
              <div><span className="rid">{s.id}</span> <strong>{info?.name ?? s.id}</strong> <span className="muted small">{info?.whatItDoes}</span></div>
              <div className="row">
                <button className="sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${s.id} up`}>↑</button>
                <button className="sm" disabled={i === d.routines.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${s.id} down`}>↓</button>
                <button className="sm danger" onClick={() => set(d.routines.filter((_, j) => j !== i))} aria-label={`Remove ${s.id}`}>Remove</button>
              </div>
            </div>
            {info && info.params.length > 0 && <div className="grid2">{info.params.map(prm => (
              <ParamInput key={prm.key} prm={prm} routine={s.id} value={s.params?.[prm.key]} kinds={cat.kinds}
                onChange={v => set(d.routines.map((x, j) => j === i ? { ...x, params: { ...(x.params ?? {}), [prm.key]: v } } : x))} />
            ))}</div>}
          </div>
        )
      })}
      <div className="row">
        <select value={adding} onChange={e => setAdding(e.target.value)} aria-label="Routine to add"><option value="">Add a routine…</option>{available.map(r => <option key={r.id} value={r.id}>{r.id} {r.name}</option>)}</select>
        <button disabled={!adding} onClick={() => { const info = cat.routines.find(r => r.id === adding)!; set([...d.routines, { id: adding, params: Object.fromEntries(info.params.filter(p => p.default != null).map(p => [p.key, p.default])) }]); setAdding('') }}>Add</button>
      </div>
    </div>
  )
}

function ParamInput({ prm, routine, value, kinds, onChange }: { prm: RoutineParam; routine: string; value: unknown; kinds: string[]; onChange: (v: unknown) => void }) {
  const v = value ?? prm.default ?? ''
  if (prm.kind === 'map') return <div style={{ gridColumn: '1 / -1' }}><Field label={prm.label} help={prm.help}><MapEditor value={(value as Record<string, string>) ?? {}} onChange={onChange} values={routine === 'r7' ? kinds : null} /></Field></div>
  if (prm.kind === 'bool') return <label className="check"><input type="checkbox" checked={String(v) === 'true'} onChange={e => onChange(e.target.checked)} /> {prm.label}</label>
  if (prm.kind.startsWith('select:')) return <Field label={prm.label} help={prm.help}><select value={String(v)} onChange={e => onChange(e.target.value)}>{prm.kind.slice(7).split(',').map(o => <option key={o} value={o}>{o}</option>)}</select></Field>
  if (prm.kind === 'number') return <Field label={prm.label} help={prm.help}><input type="number" step="0.01" value={String(v)} onChange={e => onChange(Number(e.target.value))} /></Field>
  return <Field label={prm.label} help={prm.help}><input value={Array.isArray(v) ? v.join(',') : String(v)} onChange={e => onChange(e.target.value)} /></Field>
}

/** Key/value table. For charge codes the value is chosen from the kinds. */
function MapEditor({ value, onChange, values }: { value: Record<string, string>; onChange: (v: Record<string, string>) => void; values: string[] | null }) {
  const [k, setK] = useState('')
  const [val, setVal] = useState(values?.[0] ?? '')
  const [filter, setFilter] = useState('')
  const entries = Object.entries(value).filter(([a, b]) => !filter || `${a} ${b}`.toLowerCase().includes(filter.toLowerCase()))
  return (
    <div className="map-editor">
      {Object.keys(value).length > 8 && <input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Find" aria-label="Find in table" />}
      <div className="table-scroll" style={{ maxHeight: 260 }}>
        <table className="dense"><tbody>
          {entries.map(([a, b]) => (
            <tr key={a}><td className="mono">{a}</td>
              <td>{values ? <select value={b} onChange={e => onChange({ ...value, [a]: e.target.value })} aria-label={`Kind for ${a}`}>{values.map(x => <option key={x} value={x}>{KIND_LABELS[x] ?? x}</option>)}</select>
                : <input value={b} onChange={e => onChange({ ...value, [a]: e.target.value })} aria-label={`Value for ${a}`} />}</td>
              <td><button className="sm" onClick={() => { const c = { ...value }; delete c[a]; onChange(c) }} aria-label={`Remove ${a}`}>×</button></td></tr>
          ))}
          {entries.length === 0 && <tr><td className="muted small" colSpan={3}>Empty.</td></tr>}
        </tbody></table>
      </div>
      <div className="row">
        <input value={k} onChange={e => setK(e.target.value.trim())} placeholder={values ? 'Code, for example B720' : 'Vendor value'} aria-label="New key" style={{ width: 170 }} />
        {values ? <select value={val} onChange={e => setVal(e.target.value)} aria-label="New kind">{values.map(x => <option key={x} value={x}>{KIND_LABELS[x] ?? x}</option>)}</select>
          : <input value={val} onChange={e => setVal(e.target.value)} placeholder="Our value" aria-label="New value" style={{ width: 200 }} />}
        <button className="sm" disabled={!k} onClick={() => { onChange({ ...value, [k]: val }); setK('') }}>Add</button>
      </div>
    </div>
  )
}

interface TestDoc { invoiceNumber: string; documentType: string; poNumber: string; transactionId: string; customer: { customerCode: string; tenantId: string; platform: string }; summary: Record<string, number>; stated: { total?: number | null }; lines: number; held: boolean; trace: string[]; holdDetails: { code: string; message: string; title: string; whatToDo: string }[] }

export function TryFile({ id, dirty }: { id: string; dirty: boolean }) {
  const [text, setText] = useState('')
  const [res, setRes] = useState<{ failed?: string | null; documents: TestDoc[]; canonical: unknown } | null>(null)
  const [error, setError] = useState<string | null>(null)
  async function run() {
    setError(null); setRes(null)
    try { setRes(await api(`/api/profiles/${id}/test`, { body: { text } })) } catch (e) { setError((e as Error).message) }
  }
  return (
    <div className="stack" data-testid="try-file">
      <div className="card stack">
        <p className="muted small">Runs the saved draft on a file. Nothing is stored or sent.{dirty ? ' Save the draft first to try your latest changes.' : ''}</p>
        <input type="file" aria-label="Sample file" onChange={e => { const f = e.target.files?.[0]; if (f) f.text().then(setText) }} />
        <textarea className="code" rows={8} value={text} onChange={e => setText(e.target.value)} spellCheck={false} aria-label="Sample text" />
        <div className="row"><button className="primary" disabled={!text.trim()} onClick={run}>Run the profile</button></div>
        <ErrorText error={error} />
      </div>
      {res?.failed && <div className="verdict warn"><strong>The file could not be read.</strong> <span>{res.failed}</span></div>}
      {res?.documents.map((d, i) => <DocResult key={i} d={d} />)}
      {res && res.documents.length > 0 && <details><summary>Canonical document (JSON)</summary><pre className="log tall">{JSON.stringify(res.canonical, null, 2)}</pre></details>}
    </div>
  )
}

export function DocResult({ d }: { d: TestDoc }) {
  const s = d.summary
  const money = (n?: number | null) => (n == null ? '-' : n.toFixed(2))
  return (
    <div className="card stack" data-testid="doc-result">
      <div className="row between">
        <h3 style={{ margin: 0 }}>{d.documentType === 'credit' ? 'Credit' : 'Invoice'} {d.invoiceNumber || '(no number)'} <span className="muted small">PO {d.poNumber || '-'} · customer {d.customer.customerCode || '-'}</span></h3>
        <span className={`pill ${d.held ? 'bad' : 'good'}`}>{d.held ? 'Held' : 'Ready to deliver'}</span>
      </div>
      {d.holdDetails.map((h, i) => <div key={i} className="verdict warn"><strong>{h.code}</strong> <span>{h.message}</span><span className="small" style={{ flexBasis: '100%' }}><b>What to do:</b> {h.whatToDo}</span></div>)}
      <dl className="doc-totals wide">
        <dt>Lines ({d.lines})</dt><dd>{money(s.subtotal)}</dd><dt>Tax</dt><dd>{money(s.tax)}</dd><dt>Freight</dt><dd>{money(s.shipping)}</dd>
        <dt>Discount</dt><dd>{money(s.discount)}</dd><dt>Deposit</dt><dd>{money(s.deposit)}</dd><dt>Other</dt><dd>{money(s.other)}</dd>
        <dt><b>Total</b></dt><dd><b>{money(s.total)}</b></dd><dt>Vendor&apos;s total</dt><dd className={d.stated.total != null && Math.abs(d.stated.total - s.total) > 0.01 ? 'diff' : ''}>{money(d.stated.total)}</dd>
      </dl>
      <details><summary>Steps ({d.trace.length})</summary><ol className="small trace">{d.trace.map((t, i) => <li key={i}>{t}</li>)}</ol></details>
    </div>
  )
}

interface ParityFile { id: string; name: string; source: string; invoices: number; passed: boolean; failed?: string | null; held: { invoiceNumber: string; codes: string[] }[]; diffs: { key: string; invoice: string; field: string; expected: string; actual: string; money: boolean; explanation?: string | null }[] }
interface ParityResult { files: ParityFile[]; unexplainedMoney: number; checks: { key: string; ok: boolean; text: string }[]; go: boolean; golive: { shadowStarted?: string | null; owner?: string | null; ownerApprovedAt?: string | null; rollbackReady: boolean; notes?: string | null }; shadowDays: number }

export function ParityPanel({ id, cat }: { id: string; cat: Catalog }) {
  const { can } = useAuth()
  const r = useAsync(() => api<ParityResult>(`/api/profiles/${id}/parity`), [id])
  const [error, setError] = useState<string | null>(null)
  const [add, setAdd] = useState({ name: '', text: '', oncareRule: 'InvoiceEdi810Discount', expected: '' })
  const [gl, setGl] = useState<ParityResult['golive'] | null>(null)
  const golive = gl ?? r.data?.golive
  async function addGolden() {
    setError(null)
    try {
      const body = add.oncareRule === 'manual'
        ? { name: add.name, text: add.text, expected: JSON.parse(add.expected || '[]') }
        : { name: add.name, text: add.text, oncareRule: add.oncareRule }
      await api(`/api/profiles/${id}/golden`, { body }); setAdd({ ...add, name: '', text: '' }); r.reload(); toast.success('Golden file saved and replayed.')
    } catch (e) { setError((e as Error).message) }
  }
  async function explain(gid: string, key: string, note: string) {
    try { await api(`/api/profiles/${id}/golden/${gid}/explain`, { body: { key, note } }); r.reload() } catch (e) { setError((e as Error).message) }
  }
  async function saveGolive() {
    try { await api(`/api/profiles/${id}/golive`, { method: 'PUT', body: golive }); setGl(null); r.reload(); toast.success('Go-live checklist saved.') } catch (e) { setError((e as Error).message) }
  }
  return (
    <div className="stack" data-testid="parity">
      <ErrorText error={error ?? r.error} />
      {r.data && <div className={`verdict ${r.data.go ? 'ok' : 'warn'}`} data-testid="go-verdict"><strong>{r.data.go ? 'GO' : 'NO GO yet'}</strong> <span>{r.data.go ? 'Every check passes. Switch the feed; the old path stays ready to roll back.' : 'Every check below must pass before the vendor switches.'}</span></div>}
      {r.data && <div className="card stack">
        <h3 style={{ margin: 0 }}>Go / no-go</h3>
        <ul className="checklist">{r.data.checks.map(c => <li key={c.key} className={c.ok ? 'ok' : 'no'}><span aria-hidden>{c.ok ? '✓' : '○'}</span> {c.text}</li>)}</ul>
        {golive && <fieldset className="plain" disabled={!can('Editor')}><div className="grid2">
          <Field label="Shadow run started" help="Live copies for at least 5 working days."><input type="date" value={golive.shadowStarted ?? ''} onChange={e => setGl({ ...golive, shadowStarted: e.target.value })} /></Field>
          <Field label="Business owner (go decision)"><input value={golive.owner ?? ''} onChange={e => setGl({ ...golive, owner: e.target.value })} aria-label="Business owner" /></Field>
          <Field label="Go given on"><input type="date" value={golive.ownerApprovedAt ?? ''} onChange={e => setGl({ ...golive, ownerApprovedAt: e.target.value })} /></Field>
          <label className="check"><input type="checkbox" checked={golive.rollbackReady} onChange={e => setGl({ ...golive, rollbackReady: e.target.checked })} /> The old path stays ready to roll back</label>
        </div>{gl && <button className="primary" onClick={saveGolive}>Save checklist</button>}</fieldset>}
      </div>}
      <div className="card stack">
        <h3 style={{ margin: 0 }}>Golden files</h3>
        <p className="muted small">Real files with the output the old path produced. Each is replayed through the draft; every money difference must be explained before go-live.</p>
        {r.data?.files.map(f => (
          <div key={f.id} className="golden" data-testid="golden-file">
            <div className="row between"><strong>{f.name}</strong><span className={`pill ${f.passed ? 'good' : 'bad'}`}>{f.passed ? 'Matches (or explained)' : `${f.diffs.filter(x => !x.explanation).length} unexplained`}</span></div>
            <div className="small muted">{f.invoices} invoice(s) · old path: {f.source.replace('oncare:', 'OnCare parser ')}{f.held.length > 0 ? ` · held now: ${f.held.map(h => `${h.invoiceNumber} (${h.codes.join(', ')})`).join('; ')}` : ''}</div>
            {f.failed && <div className="error">{f.failed}</div>}
            {f.diffs.length > 0 && <table className="dense"><thead><tr><th>Invoice</th><th>Field</th><th className="num">Old path</th><th className="num">New path</th><th>Explanation</th></tr></thead><tbody>
              {f.diffs.map(x => <tr key={x.key} className={x.explanation ? '' : 'unexplained'}><td>{x.invoice}</td><td>{x.field}{x.money ? '' : ' (not money)'}</td><td className="num">{x.expected}</td><td className="num">{x.actual}</td>
                <td>{x.explanation ? <span className="small">{x.explanation} {can('Editor') && <button className="sm" onClick={() => explain(f.id, x.key, '')}>Clear</button>}</span>
                  : can('Editor') && <ExplainBox onSave={n => explain(f.id, x.key, n)} />}</td></tr>)}
            </tbody></table>}
          </div>
        ))}
        {can('Editor') && <div className="stack add-golden">
          <h4 style={{ margin: 0 }}>Add a golden file</h4>
          <div className="grid2">
            <Field label="Name"><input value={add.name} onChange={e => setAdd({ ...add, name: e.target.value })} placeholder="for example Nov 3 invoice batch" aria-label="Golden name" /></Field>
            <Field label="Old path output" help="OnCare's parser can produce it from the file, or paste the expected totals."><select value={add.oncareRule} onChange={e => setAdd({ ...add, oncareRule: e.target.value })} aria-label="Old path">
              {cat.oncareRules.map(o => <option key={o.key} value={o.key}>OnCare parser: {o.title}</option>)}<option value="manual">I will paste the expected totals</option></select></Field>
          </div>
          <input type="file" aria-label="Golden input file" onChange={e => { const f = e.target.files?.[0]; if (f) { f.text().then(t => setAdd(a => ({ ...a, text: t, name: a.name || f.name }))) } }} />
          <textarea className="code" rows={5} value={add.text} onChange={e => setAdd({ ...add, text: e.target.value })} placeholder="The real input file" aria-label="Golden input" spellCheck={false} />
          {add.oncareRule === 'manual' && <textarea className="code" rows={4} value={add.expected} onChange={e => setAdd({ ...add, expected: e.target.value })} spellCheck={false}
            placeholder='[{"invoiceNumber":"INV1","subtotal":100,"tax":8,"shipping":5,"other":0,"total":113}]' aria-label="Expected totals" />}
          <div className="row"><button className="primary" disabled={!add.text.trim()} onClick={addGolden}>Save and replay</button></div>
        </div>}
      </div>
    </div>
  )
}

function ExplainBox({ onSave }: { onSave: (note: string) => void }) {
  const [n, setN] = useState('')
  return <div className="row"><input value={n} onChange={e => setN(e.target.value)} placeholder="Why is this expected?" aria-label="Explanation" style={{ minWidth: 180, flex: 1 }} /><button className="sm" disabled={!n.trim()} onClick={() => onSave(n)}>Explain</button></div>
}

function History({ pd }: { pd: ProfileDetail }) {
  const [open, setOpen] = useState<number | null>(null)
  if (pd.versions.length === 0) return <div className="card"><p className="muted">No approved versions yet. Channels can only use a profile after a second person approves it.</p></div>
  return (
    <div className="card stack">
      <table className="dense">
        <thead><tr><th>Version</th><th>Written by</th><th>Approved by</th><th>When</th><th>Note</th><th></th></tr></thead>
        <tbody>{pd.versions.map(v => <tr key={v.version}><td>v{v.version}{v.version === pd.approvedVersion ? ' (running)' : ''}</td><td>{v.author}</td><td>{v.approvedBy}</td><td>{fmt(v.approvedAt)}</td><td className="small">{v.note}</td>
          <td><button className="sm" onClick={() => setOpen(open === v.version ? null : v.version)}>{open === v.version ? 'Hide' : 'Show'}</button></td></tr>)}</tbody>
      </table>
      {open != null && <pre className="log tall">{JSON.stringify(pd.versions.find(v => v.version === open)?.definition, null, 2)}</pre>}
    </div>
  )
}
