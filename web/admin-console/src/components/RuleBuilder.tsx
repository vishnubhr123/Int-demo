import type { FilterRule } from '../api'

const CONDITIONS: [string, string, boolean][] = [
  ['equals', 'equals', true], ['notEquals', 'does not equal', true], ['contains', 'contains', true], ['notContains', 'does not contain', true],
  ['startsWith', 'starts with', true], ['matches', 'matches the pattern', true], ['greaterThan', 'is greater than', true], ['lessThan', 'is less than', true],
  ['exists', 'exists', false], ['notExists', 'does not exist', false], ['notEmpty', 'is not empty', false], ['empty', 'is empty', false],
]
const takesValues = (c: string) => CONDITIONS.find(x => x[0] === c)?.[2] ?? true
const EXAMPLES: [string, string][] = [['ST.01', 'X12 transaction set (810, 850 …)'], ['GS.02', 'X12 sender'], ['BIG.02', 'X12 invoice number'], ['MSH.9.1', 'HL7 message type'], ['PID.3.1', 'HL7 patient id'], ['map:originalFilename', 'file name'], ['', 'the whole message']]

/**
 * Mirth Rule Builder: the message passes when the rules are true. Each rule tests a field (X12 BIG.02, HL7 PID.5.1, XML order/id,
 * a map value with map:key, or the whole message). AND binds before OR, as in Mirth.
 */
export function RuleBuilder({ rules, onChange }: { rules: FilterRule[]; onChange: (r: FilterRule[]) => void }) {
  const set = (i: number, p: Partial<FilterRule>) => onChange(rules.map((r, j) => (j === i ? { ...r, ...p } : r)))
  const move = (i: number, d: number) => { const n = [...rules]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); onChange(n) }
  return (
    <div className="stack" data-testid="rule-builder">
      <datalist id="rule-fields">{EXAMPLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</datalist>
      {rules.length === 0 && <div className="small muted">No rules: every message passes. Add a rule to accept only some messages.</div>}
      {rules.map((r, i) => (
        <div key={i} className={`rb-rule ${r.enabled ? '' : 'off'}`}>
          <div className="rb-op">
            {i === 0 ? <span className="small muted">Accept when</span> : (
              <select value={r.operator} onChange={e => set(i, { operator: e.target.value as 'AND' | 'OR' })} aria-label={`Rule ${i + 1} operator`}>
                <option value="AND">and</option><option value="OR">or</option>
              </select>
            )}
          </div>
          <input list="rule-fields" value={r.field} onChange={e => set(i, { field: e.target.value })} placeholder="field, e.g. BIG.02 (empty = whole message)" aria-label={`Rule ${i + 1} field`} className="rb-field" />
          <select value={r.condition} onChange={e => set(i, { condition: e.target.value })} aria-label={`Rule ${i + 1} condition`}>
            {CONDITIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          {takesValues(r.condition) ? (
            <input value={r.values.join(' | ')} onChange={e => set(i, { values: e.target.value.split('|').map(v => v.trim()).filter(v => v.length) })}
              placeholder="value (several: A | B | C)" aria-label={`Rule ${i + 1} values`} className="rb-values" />
          ) : <span className="rb-values" />}
          <label className="check small" title="Ignore upper and lower case"><input type="checkbox" checked={r.ignoreCase} onChange={e => set(i, { ignoreCase: e.target.checked })} /> Aa</label>
          <label className="check small" title="Switch this rule off without deleting it"><input type="checkbox" checked={r.enabled} onChange={e => set(i, { enabled: e.target.checked })} /> on</label>
          <div className="row rb-tools">
            <button type="button" className="sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">↑</button>
            <button type="button" className="sm" disabled={i === rules.length - 1} onClick={() => move(i, 1)} aria-label="Move down">↓</button>
            <button type="button" className="sm" onClick={() => onChange(rules.filter((_, j) => j !== i))} aria-label="Remove rule">×</button>
          </div>
        </div>
      ))}
      <div className="row">
        <button type="button" className="sm" disabled={rules.length >= 50} onClick={() => onChange([...rules, { operator: 'AND', field: '', condition: 'equals', values: [], ignoreCase: false, name: '', enabled: true }])}>Add rule</button>
        {rules.length > 1 && <span className="small muted">"and" is checked before "or", as in Mirth: A and B or C means (A and B) or C.</span>}
      </div>
    </div>
  )
}
