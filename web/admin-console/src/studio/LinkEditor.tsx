import { useState } from 'react'
import type { Condition, Link, MappingCatalog, Step } from '../api'
import { Field } from '../ui'

interface Props {
  link: Link
  catalog: MappingCatalog
  sourceLeaves: { path: string; label: string }[]
  lookups: string[]
  canEdit: boolean
  onSave: (l: Link) => void
  onRemove: () => void
  onClose: () => void
}

export function LinkEditor({ link, catalog, sourceLeaves, lookups, canEdit, onSave, onRemove, onClose }: Props) {
  const [l, setL] = useState<Link>(structuredClone(link))
  const [newStep, setNewStep] = useState('')
  const set = (patch: Partial<Link>) => setL(prev => ({ ...prev, ...patch }))
  const stepInfo = (op: string) => catalog.steps.find(s => s.op === op)

  const moveStep = (i: number, d: number) => {
    const s = [...l.steps]; const j = i + d
    if (j < 0 || j >= s.length) return
    ;[s[i], s[j]] = [s[j], s[i]]
    set({ steps: s })
  }
  const setStep = (i: number, patch: Partial<Step>) => set({ steps: l.steps.map((s, k) => (k === i ? { ...s, ...patch } : s)) })

  return (
    <div className="card editor-panel">
      <div className="row between">
        <strong>Line settings</strong>
        <button className="icon" onClick={onClose} aria-label="Close">×</button>
      </div>
      <fieldset disabled={!canEdit} className="plain stack">
        <div className="grid2">
          <div className="stack">
            <Field label="Fills this target field"><input readOnly value={l.target} /></Field>
            <div>
              <div className="label">Takes its value from</div>
              {l.sources.length === 0 && <div className="small muted">Nothing: a fixed value is used.</div>}
              {l.sources.map((s, i) => (
                <div key={i} className="row">
                  <code className="grow">{s}</code>
                  <button onClick={() => set({ sources: l.sources.filter((_, k) => k !== i) })}>Remove</button>
                </div>
              ))}
              <select value="" onChange={e => e.target.value && set({ sources: [...l.sources, e.target.value] })} aria-label="Add a source field">
                <option value="">Add another field…</option>
                <optgroup label="Special values">
                  <option value="$index">Row number (1, 2, 3…)</option>
                  <option value="$now:yyyyMMdd">Today's date (yyyyMMdd)</option>
                  <option value="$now:yyyy-MM-dd">Today's date (yyyy-MM-dd)</option>
                  <option value="$uuid">New unique id</option>
                </optgroup>
                <optgroup label="Fields">
                  {sourceLeaves.map(f => <option key={f.path} value={f.path}>{f.label}</option>)}
                </optgroup>
              </select>
              {l.sources.length > 1 && <Field label="Join with" help="Text placed between the values."><input value={l.join} onChange={e => set({ join: e.target.value })} /></Field>}
            </div>
            {l.sources.length === 0 && <Field label="Fixed value"><input value={l.constant ?? ''} onChange={e => set({ constant: e.target.value })} /></Field>}
            <Field label="If empty, use" help="Leave blank to skip the field when there is no value."><input value={l.default ?? ''} onChange={e => set({ default: e.target.value || null })} /></Field>
          </div>

          <div className="stack">
            <div className="label">Then change the value</div>
            {l.steps.length === 0 && <div className="small muted">No changes: the value is copied as it is.</div>}
            {l.steps.map((s, i) => {
              const info = stepInfo(s.op)
              return (
                <div key={i} className="step">
                  <div className="row between">
                    <strong>{i + 1}. {info?.label ?? s.op}</strong>
                    <span className="row">
                      <button className="mini" onClick={() => moveStep(i, -1)} aria-label="Move up">↑</button>
                      <button className="mini" onClick={() => moveStep(i, 1)} aria-label="Move down">↓</button>
                      <button className="mini" onClick={() => set({ steps: l.steps.filter((_, k) => k !== i) })} aria-label="Remove step">×</button>
                    </span>
                  </div>
                  {info?.help && <div className="small muted">{info.help}</div>}
                  <div className="row">
                    {info?.args.map(a => a === 'table'
                      ? <select key={a} value={s.args[a] ?? ''} onChange={e => setStep(i, { args: { ...s.args, [a]: e.target.value } })}>
                          <option value="">Choose lookup table…</option>{lookups.map(t => <option key={t}>{t}</option>)}
                        </select>
                      : <input key={a} placeholder={a} value={s.args[a] ?? ''} onChange={e => setStep(i, { args: { ...s.args, [a]: e.target.value } })} />)}
                  </div>
                </div>
              )
            })}
            <select value={newStep} onChange={e => { if (e.target.value) { set({ steps: [...l.steps, { op: e.target.value, args: {} }] }); setNewStep('') } }} aria-label="Add a change">
              <option value="">Add a change…</option>
              {catalog.steps.map(s => <option key={s.op} value={s.op}>{s.label}</option>)}
            </select>

            <div className="label">Only when (optional)</div>
            <div className="row">
              <select value={l.when?.source ?? ''} onChange={e => set({ when: e.target.value ? { source: e.target.value, op: l.when?.op ?? 'equals', value: l.when?.value ?? '' } : null })}>
                <option value="">Always</option>
                {sourceLeaves.map(f => <option key={f.path} value={f.path}>{f.label}</option>)}
              </select>
              {l.when && <>
                <select value={l.when.op} onChange={e => set({ when: { ...(l.when as Condition), op: e.target.value } })}>{catalog.conditions.map(c => <option key={c}>{c}</option>)}</select>
                <input placeholder="value" value={l.when.value} onChange={e => set({ when: { ...(l.when as Condition), value: e.target.value } })} />
              </>}
            </div>
          </div>
        </div>
        <div className="row">
          <button className="primary" onClick={() => onSave(l)}>Apply</button>
          <button className="danger" onClick={onRemove}>Delete this line</button>
        </div>
      </fieldset>
    </div>
  )
}
