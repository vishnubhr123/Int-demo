import { useState } from 'react'
import { api, type FieldNode, type FormatOptions } from '../api'
import { toast } from '../components/Toast'
import { leavesOf } from '../studio/Tree'
import { ErrorText, Field, Modal, PageHead, useAsync } from '../ui'
import { useAuth } from '../auth'

export interface PartnerField { key: string; label?: string; path: string }
export interface Partner {
  id: string; name: string; format: string; options: FormatOptions
  identifyPath: string; identifyValue: string; fields: PartnerField[]; sample: string
}
const FORMATS = [['x12', 'EDI (X12)'], ['edifact', 'EDI (EDIFACT)'], ['hl7', 'HL7'], ['csv', 'CSV'], ['json', 'JSON'], ['xml', 'XML']]
const COMMON = ['SKU', 'Quantity', 'Unit price', 'Unit of measure', 'Description', 'PO number', 'Invoice number', 'Date', 'Ship-to name', 'Total amount']
const blank = (): Omit<Partner, 'id'> => ({ name: '', format: 'x12', options: {} as FormatOptions, identifyPath: '', identifyValue: '', fields: [], sample: '' })

export function Partners() {
  const { can } = useAuth()
  const { data, error, reload } = useAsync(() => api<Partner[]>('/api/partners'), [])
  const [edit, setEdit] = useState<(Omit<Partner, 'id'> & { id?: string }) | null>(null)
  return (
    <>
      <PageHead title="Partners and field rules">
        {can('Editor') && <button className="primary" onClick={() => setEdit(blank())}>New partner</button>}
      </PageHead>
      <p className="muted">A partner is a vendor or customer. Tell NexBridge where each partner keeps things like the SKU or the quantity. Then any two partners can be connected without knowing EDI.</p>
      <ErrorText error={error} />
      <div className="card" data-testid="partner-list">
        {(data ?? []).length === 0 && <p className="muted">No partners yet.</p>}
        {(data ?? []).map(p => (
          <div key={p.id} className="row" style={{ justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--border, #e5e7eb)' }}>
            <span><strong>{p.name}</strong> <span className="small muted">{FORMATS.find(f => f[0] === p.format)?.[1]} · {p.fields.map(f => f.key).join(', ') || 'no fields yet'}</span></span>
            {can('Editor') && <span className="row"><button onClick={() => setEdit(p)}>Edit</button>
              <button onClick={async () => { if (confirm(`Delete ${p.name}?`)) { await api(`/api/partners/${p.id}`, { method: 'DELETE' }); reload() } }}>Delete</button></span>}
          </div>
        ))}
      </div>
      {can('Editor') && <TryFile partners={data ?? []} />}
      {edit && <Editor initial={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload() }} />}
    </>
  )
}

function Editor({ initial, onClose, onSaved }: { initial: Omit<Partner, 'id'> & { id?: string }; onClose: () => void; onSaved: () => void }) {
  const [p, setP] = useState(initial)
  const [tree, setTree] = useState<FieldNode | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const leaves = leavesOf(tree)
  const pathOptions = leaves.map(n => ({ path: n.path, text: `${n.label ?? n.name}${n.sample ? `  =  ${n.sample.trim()}` : ''}  (${n.path})` }))
  const sampleOf = (path: string) => leaves.find(n => n.path === path)?.sample?.trim() ?? ''

  async function read(text = p.sample) {
    setError(null); setInfo(null)
    try {
      const r = await api<{ tree: FieldNode; documents: number }>('/api/mappings/inspect', { body: { format: p.format, text, options: p.options } })
      setTree(r.tree); setInfo(`Read ${r.documents} record(s). Now pick where each field sits.`)
    } catch (e) { setTree(null); setError((e as Error).message) }
  }
  const setField = (i: number, patch: Partial<PartnerField>) => setP({ ...p, fields: p.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)) })
  async function save() {
    setError(null)
    try {
      const body = { ...p, fields: p.fields.filter(f => f.key && f.path) }
      if (p.id) await api(`/api/partners/${p.id}`, { method: 'PUT', body }); else await api('/api/partners', { body })
      toast.success('Partner saved.'); onSaved()
    } catch (e) { setError((e as Error).message) }
  }
  const x12ish = p.format === 'x12' || p.format === 'edifact'
  return (
    <Modal title={p.id ? `Edit ${p.name}` : 'New partner'} onClose={onClose} wide>
      <div className="stack" data-testid="partner-editor">
        <div className="grid2">
          <Field label="Partner name *"><input value={p.name} onChange={e => setP({ ...p, name: e.target.value })} placeholder="Medline" /></Field>
          <Field label="Their file format">
            <select value={p.format} onChange={e => { setP({ ...p, format: e.target.value }); setTree(null) }}>{FORMATS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </Field>
        </div>
        {x12ish && (
          <div className="grid2">
            <Field label="Document type (when we send to them)" help="For example 850 or 810."><input value={p.options.setId ?? ''} onChange={e => setP({ ...p, options: { ...p.options, setId: e.target.value } })} /></Field>
            <Field label="Our ID / their ID (when we send to them)">
              <span className="row"><input value={p.options.senderId ?? ''} onChange={e => setP({ ...p, options: { ...p.options, senderId: e.target.value } })} placeholder="ours" />
                <input value={p.options.receiverId ?? ''} onChange={e => setP({ ...p, options: { ...p.options, receiverId: e.target.value } })} placeholder="theirs" /></span>
            </Field>
          </div>
        )}
        <Field label="A sample file from this partner" help="Paste it or upload it. NexBridge reads it and lists the fields, so you pick from a list.">
          <textarea className="code" rows={5} value={p.sample} onChange={e => setP({ ...p, sample: e.target.value })} spellCheck={false} data-testid="partner-sample" />
        </Field>
        <div className="row">
          <input type="file" onChange={e => { const f = e.target.files?.[0]; if (f) { const r = new FileReader(); r.onload = () => { const t = String(r.result ?? ''); setP(x => ({ ...x, sample: t })); read(t) }; r.readAsText(f) } }} />
          <button disabled={!p.sample} onClick={() => read()} data-testid="partner-read">Read sample</button>
        </div>
        {info && <div className="small">{info}</div>}
        <ErrorText error={error} />
        {tree && (
          <>
            <h4>How do we know a file is from this partner?</h4>
            <div className="grid2">
              <Field label="Look at this field">
                <select value={p.identifyPath} onChange={e => setP({ ...p, identifyPath: e.target.value, identifyValue: sampleOf(e.target.value) })} data-testid="partner-identify">
                  <option value="">Choose…</option>{pathOptions.map(o => <option key={o.path} value={o.path}>{o.text}</option>)}
                </select>
              </Field>
              <Field label="It says"><input value={p.identifyValue} onChange={e => setP({ ...p, identifyValue: e.target.value })} /></Field>
            </div>
            <h4>Where does this partner keep each thing?</h4>
            <datalist id="common-fields">{COMMON.map(c => <option key={c} value={c} />)}</datalist>
            {p.fields.map((f, i) => (
              <div key={i} className="row" data-testid="partner-field-row">
                <input list="common-fields" value={f.key} onChange={e => setField(i, { key: e.target.value })} placeholder="Business name, e.g. SKU" style={{ maxWidth: 220 }} />
                <select value={f.path} onChange={e => setField(i, { path: e.target.value })} style={{ flex: 1 }}>
                  <option value="">Where is it in their file…</option>{pathOptions.map(o => <option key={o.path} value={o.path}>{o.text}</option>)}
                </select>
                <button onClick={() => setP({ ...p, fields: p.fields.filter((_, j) => j !== i) })} aria-label="Remove">×</button>
              </div>
            ))}
            <div><button onClick={() => setP({ ...p, fields: [...p.fields, { key: '', path: '' }] })} data-testid="partner-add-field">Add a field</button></div>
          </>
        )}
        <div className="row"><button className="primary" onClick={save} disabled={!p.name} data-testid="partner-save">Save partner</button><button onClick={onClose}>Cancel</button></div>
      </div>
    </Modal>
  )
}

function TryFile({ partners }: { partners: Partner[] }) {
  const [text, setText] = useState('')
  const [to, setTo] = useState('')
  const [found, setFound] = useState<{ name: string; values: Record<string, string | null> }[] | null>(null)
  const [out, setOut] = useState<{ from: string; output: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  async function detect() {
    setError(null); setOut(null)
    try { setFound((await api<{ matches: { name: string; values: Record<string, string | null> }[] }>('/api/partners/detect', { body: { text } })).matches) } catch (e) { setError((e as Error).message) }
  }
  async function convert() {
    setError(null)
    try { setOut(await api<{ from: string; output: string }>('/api/partners/convert', { body: { text, toId: to } })) } catch (e) { setError((e as Error).message) }
  }
  return (
    <div className="card stack" style={{ marginTop: 12 }} data-testid="partner-try">
      <h3>Try a file</h3>
      <p className="muted">Paste a file. NexBridge tells you who sent it, shows what it found for each field, and can convert it for another partner.</p>
      <textarea className="code" rows={5} value={text} onChange={e => setText(e.target.value)} spellCheck={false} placeholder="Paste a file here" data-testid="try-text" />
      <div className="row">
        <button disabled={!text} onClick={detect} data-testid="try-detect">Who sent this?</button>
        <select value={to} onChange={e => setTo(e.target.value)} aria-label="Convert for"><option value="">Convert for…</option>{partners.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <button className="primary" disabled={!text || !to} onClick={convert} data-testid="try-convert">Convert</button>
      </div>
      <ErrorText error={error} />
      {found && found.length === 0 && <div className="small">No partner recognised this file.</div>}
      {found?.map(m => <div key={m.name} className="small" data-testid="try-found"><strong>{m.name}</strong>: {Object.entries(m.values).map(([k, v]) => `${k} = ${v ?? '(not found)'}`).join(', ')}</div>)}
      {out && <><div className="small">Converted from {out.from}:</div><pre className="code" data-testid="try-output" style={{ whiteSpace: 'pre-wrap' }}>{out.output}</pre></>}
    </div>
  )
}
