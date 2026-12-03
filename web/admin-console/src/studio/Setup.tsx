import type { FormatOptions, MappingCatalog, MappingDef } from '../api'
import { Field } from '../ui'

const LABELS: Record<string, string> = {
  x12: 'EDI (X12)', edifact: 'EDI (EDIFACT)', hl7: 'HL7 v2', cda: 'HL7 v3 / CDA (XML)', ncpdp: 'NCPDP D.0 (pharmacy)',
  json: 'JSON', xml: 'XML', csv: 'CSV / delimited', fixed: 'Fixed-width text', xlsx: 'Excel (.xlsx), reading only',
}

/** Fixed-width layout: one row per field, stored as "name:length,name:length". */
function FixedLayout({ o, set, side }: { o: FormatOptions; set: (p: Partial<FormatOptions>) => void; side: 'source' | 'target' }) {
  const spec = o.fixedLayout ?? ''
  const fields = spec.split(',').map(s => s.trim()).filter(Boolean).map(s => { const i = s.lastIndexOf(':'); return i > 0 ? { name: s.slice(0, i), len: s.slice(i + 1) } : { name: s, len: '' } })
  const save = (f: { name: string; len: string }[]) => set({ fixedLayout: f.map(x => `${x.name.trim()}:${x.len.trim()}`).join(',') })
  let pos = 1
  return (
    <div className="stack">
      <Field label="Fields, in order" help="Each line of the file is one record. Give each field a name and a width in characters.">
        <div className="fixed-layout">
          {fields.length === 0 && <p className="small muted">No fields yet.</p>}
          {fields.map((f, i) => {
            const start = pos; pos += Number(f.len) || 0
            return (
              <div className="row" key={i}>
                <input aria-label={`Field ${i + 1} name`} value={f.name} placeholder="name" onChange={e => save(fields.map((x, j) => j === i ? { ...x, name: e.target.value.replace(/[,:]/g, '') } : x))} />
                <input aria-label={`Field ${i + 1} width`} type="number" min={1} style={{ width: 80 }} value={f.len} onChange={e => save(fields.map((x, j) => j === i ? { ...x, len: e.target.value } : x))} />
                <span className="small muted">from {start}</span>
                <button className="sm" onClick={() => save(fields.filter((_, j) => j !== i))} aria-label={`Remove field ${i + 1}`}>Remove</button>
              </div>
            )
          })}
          <button className="sm" onClick={() => save([...fields, { name: `field${fields.length + 1}`, len: '10' }])}>Add field</button>
        </div>
      </Field>
      {side === 'source'
        ? <label className="check"><input type="checkbox" checked={o.eachRowIsDocument} onChange={e => set({ eachRowIsDocument: e.target.checked })} /> Treat every line as its own record <span className="small muted">(otherwise all lines form one record with a list called "rows")</span></label>
        : <Field label="Repeating list that becomes the lines" help="Leave empty to use a list called rows."><input value={o.rowsPath} onChange={e => set({ rowsPath: e.target.value })} placeholder="for example lines" /></Field>}
      <p className="small muted">Numbers are right-aligned when written; other values are left-aligned and padded with spaces.</p>
    </div>
  )
}

function Options({ side, format, o, set, catalog }: { side: 'source' | 'target'; format: string; o: FormatOptions; set: (p: Partial<FormatOptions>) => void; catalog: MappingCatalog }) {
  if (format === 'fixed') return <FixedLayout o={o} set={set} side={side} />
  if (format === 'cda') return <p className="small muted">{side === 'source' ? 'Paste a CDA document. Fields are named by element (for example ClinicalDocument.recordTarget.patientRole.id.@extension).' : 'The output is a ClinicalDocument in the urn:hl7-org:v3 namespace. Use a sample CDA as the result sample so its fields appear on the right.'}</p>
  if (format === 'ncpdp') return <p className="small muted">{side === 'source' ? 'NCPDP Telecommunication D.0 claims or responses. The header fields are under header; segments are listed under segments and transactions with their two-letter field ids (for example D7 = product id).' : 'Write header.* and segments with AM (segment id) and fields. The header kind "response" writes a response header.'}</p>
  if (format === 'hl7') return <p className="small muted">{side === 'source' ? 'HL7 v2 messages. Fields are named by segment and position, for example PID.5.1 for the family name.' : 'Fields are written by segment and position, for example MSH.9.1 or PID.3.1. Segments are separated by carriage returns.'}</p>
  if (format === 'edifact' && side === 'target') return (
    <div className="grid2">
      <Field label="Our ID (sender, UNB)"><input value={o.senderId} onChange={e => set({ senderId: e.target.value })} /></Field>
      <Field label="Partner ID (receiver, UNB)"><input value={o.receiverId} onChange={e => set({ receiverId: e.target.value })} /></Field>
      <label className="check"><input type="checkbox" checked={o.newLines} onChange={e => set({ newLines: e.target.checked })} /> Start every segment on a new line</label>
    </div>
  )
  if (format === 'xml' && side === 'source') return <p className="small muted">Fields are named by element; attributes start with @.</p>
  if (format === 'xlsx') return (
    <div className="stack">
      <div className="grid2">
        <Field label="Sheet name" help="Leave empty for the first sheet."><input value={o.sheet ?? ''} onChange={e => set({ sheet: e.target.value })} /></Field>
        <Field label="First row"><select value={o.hasHeader ? 'h' : 'n'} onChange={e => set({ hasHeader: e.target.value === 'h' })}><option value="h">has column names</option><option value="n">is data</option></select></Field>
      </div>
      <label className="check"><input type="checkbox" checked={o.eachRowIsDocument} onChange={e => set({ eachRowIsDocument: e.target.checked })} /> Treat every row as its own record</label>
      <p className="small muted">Upload the workbook below. It is kept with the mapping as encoded text.</p>
    </div>
  )
  if (format === 'csv') return (
    <div className="stack">
      <div className="grid2">
        <Field label="Separator"><select value={o.delimiter} onChange={e => set({ delimiter: e.target.value })}><option value=",">Comma ,</option><option value=";">Semicolon ;</option><option value={'\t'}>Tab</option><option value="|">Pipe |</option></select></Field>
        <Field label="First row"><select value={o.hasHeader ? 'h' : 'n'} onChange={e => set({ hasHeader: e.target.value === 'h' })}><option value="h">has column names</option><option value="n">is data</option></select></Field>
      </div>
      {side === 'source'
        ? <label className="check"><input type="checkbox" checked={o.eachRowIsDocument} onChange={e => set({ eachRowIsDocument: e.target.checked })} /> Treat every row as its own record <span className="small muted">(otherwise all rows form one record with a list called "rows")</span></label>
        : <Field label="Repeating list that becomes the rows" help="Leave empty if the output is one row. Fields outside the list repeat on every row."><input value={o.rowsPath} onChange={e => set({ rowsPath: e.target.value })} placeholder="for example lines" /></Field>}
    </div>
  )
  if (format === 'json') return side === 'source'
    ? <label className="check"><input type="checkbox" checked={o.eachRowIsDocument} onChange={e => set({ eachRowIsDocument: e.target.checked })} /> If the file is a list, treat every item as its own record</label>
    : <label className="check"><input type="checkbox" checked={o.pretty} onChange={e => set({ pretty: e.target.checked })} /> Easy-to-read layout</label>
  if (format === 'xml' && side === 'target') return <Field label="Name of the outer XML element"><input value={o.rootName} onChange={e => set({ rootName: e.target.value })} /></Field>
  if (format === 'x12' && side === 'target') return (
    <div className="stack">
      <Field label="Transaction set *" help="The document type to create."><select value={o.setId} onChange={e => set({ setId: e.target.value })}>
        <option value="">Choose…</option>{catalog.x12Sets.map(s => <option key={s.code} value={s.code}>{s.code} {s.name}</option>)}
      </select></Field>
      <div className="grid2">
        <Field label="Our ID (sender)"><input value={o.senderId} onChange={e => set({ senderId: e.target.value })} /></Field>
        <Field label="Sender qualifier"><input value={o.senderQualifier} onChange={e => set({ senderQualifier: e.target.value })} maxLength={2} /></Field>
        <Field label="Partner ID (receiver)"><input value={o.receiverId} onChange={e => set({ receiverId: e.target.value })} /></Field>
        <Field label="Receiver qualifier"><input value={o.receiverQualifier} onChange={e => set({ receiverQualifier: e.target.value })} maxLength={2} /></Field>
        <Field label="Production or test"><select value={o.usage} onChange={e => set({ usage: e.target.value })}><option value="P">Production (P)</option><option value="T">Test (T)</option></select></Field>
        <Field label="Version (ISA12)"><input value={o.version} onChange={e => set({ version: e.target.value })} /></Field>
      </div>
      <label className="check"><input type="checkbox" checked={o.newLines} onChange={e => set({ newLines: e.target.checked })} /> Start every segment on a new line</label>
    </div>
  )
  return <p className="small muted">No settings needed.</p>
}

interface Props {
  def: MappingDef
  catalog: MappingCatalog
  disabled: boolean
  sourceText: string
  targetText: string
  onDef: (d: MappingDef) => void
  onSource: (t: string) => void
  onTarget: (t: string) => void
  onRead: () => void
  info: string | null
  error: string | null
}

function upload(file: File | undefined, cb: (t: string) => void, binary = false) {
  if (!file) return
  const r = new FileReader()
  r.onload = () => cb(binary ? String(r.result ?? '').replace(/^data:[^,]*,/, '') : String(r.result ?? ''))
  if (binary) r.readAsDataURL(file); else r.readAsText(file)
}

export function Setup({ def, catalog, disabled, sourceText, targetText, onDef, onSource, onTarget, onRead, info, error }: Props) {
  const setSrc = (p: Partial<FormatOptions>) => onDef({ ...def, source: { ...def.source, ...p } })
  const setTgt = (p: Partial<FormatOptions>) => onDef({ ...def, target: { ...def.target, ...p } })
  return (
    <fieldset className="plain" disabled={disabled}>
      <div className="grid2">
        <div className="card stack">
          <h3>1. Data coming in</h3>
          <Field label="Format"><select value={def.sourceFormat} onChange={e => onDef({ ...def, sourceFormat: e.target.value })}>{catalog.formats.map(f => <option key={f} value={f}>{LABELS[f] ?? f}</option>)}</select></Field>
          <Options side="source" format={def.sourceFormat} o={def.source} set={setSrc} catalog={catalog} />
          <Field label="Sample file" help="Paste a real example, or upload one. It stays with this mapping.">
            <textarea className="code" rows={10} value={sourceText} onChange={e => onSource(e.target.value)} spellCheck={false} />
          </Field>
          <input type="file" onChange={e => upload(e.target.files?.[0], onSource, def.sourceFormat === 'xlsx')} aria-label="Upload source sample" />
        </div>
        <div className="card stack">
          <h3>2. Data going out</h3>
          <Field label="Format"><select value={def.targetFormat} onChange={e => onDef({ ...def, targetFormat: e.target.value })}>{catalog.formats.filter(f => f !== 'xlsx').map(f => <option key={f} value={f}>{LABELS[f] ?? f}</option>)}</select></Field>
          <Options side="target" format={def.targetFormat} o={def.target} set={setTgt} catalog={catalog} />
          <Field label={def.targetFormat === 'x12' ? 'Sample of the result (optional)' : 'Sample of the result'} help={def.targetFormat === 'x12' ? 'Not needed: the fields of the chosen transaction set are used.' : 'An example of what the output should look like. Its fields appear on the right of the mapper.'}>
            <textarea className="code" rows={10} value={targetText} onChange={e => onTarget(e.target.value)} spellCheck={false} />
          </Field>
          <input type="file" onChange={e => upload(e.target.files?.[0], onTarget)} aria-label="Upload target sample" />
        </div>
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <button className="primary" onClick={onRead}>Read samples</button>
        {info && <span className="notice inline">{info}</span>}
        {error && <span className="error inline">{error}</span>}
      </div>
    </fieldset>
  )
}

export function Lookups({ def, disabled, onDef }: { def: MappingDef; disabled: boolean; onDef: (d: MappingDef) => void }) {
  const toText = (t: Record<string, string>) => Object.entries(t).map(([k, v]) => `${k}=${v}`).join('\n')
  const fromText = (s: string) => Object.fromEntries(s.split('\n').filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
  const names = Object.keys(def.lookups)
  return (
    <fieldset className="plain stack" disabled={disabled}>
      <p className="muted">A lookup table translates codes, for example EA to Each, or a partner's item number to yours. Use it in a line with the change "Translate with a lookup table".</p>
      {names.map(n => (
        <div className="card" key={n}>
          <div className="row between"><strong>{n}</strong>
            <button className="danger" onClick={() => { const l = { ...def.lookups }; delete l[n]; onDef({ ...def, lookups: l }) }}>Delete table</button></div>
          <textarea className="code" rows={6} defaultValue={toText(def.lookups[n])} spellCheck={false} placeholder="one per line: from=to"
            onBlur={e => onDef({ ...def, lookups: { ...def.lookups, [n]: fromText(e.target.value) } })} />
        </div>
      ))}
      <button onClick={() => { const n = prompt('Name of the new lookup table (for example uom)'); if (n && !def.lookups[n]) onDef({ ...def, lookups: { ...def.lookups, [n]: {} } }) }}>Add lookup table</button>
    </fieldset>
  )
}
