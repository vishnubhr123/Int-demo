import { useEffect, useRef, useState } from 'react'
import type { CustomFilterProps, CustomFloatingFilterProps } from 'ag-grid-react'
import { useGridFilter } from 'ag-grid-react'
import { Icon } from '../Icon'
/** Filter for columns with a short list of values (status, type, role). The model is the chosen value, or null for "All". */
export function SelectFilter({ model, onModelChange, getValue, colDef }: CustomFilterProps<unknown, unknown, string | null>) {
  const options = ((colDef.filterParams as { options?: string[] } | undefined)?.options) ?? []
  useGridFilter({
    doesFilterPass: ({ node }) => model == null || String(getValue(node) ?? '').toLowerCase() === model.toLowerCase(),
  })
  return (
    <div style={{ padding: 12, minWidth: 200 }}>
      <select value={model ?? ''} onChange={e => onModelChange(e.target.value || null)} aria-label="Filter">
        <option value="">All</option>
        {options.map(o => <option key={o}>{o}</option>)}
      </select>
    </div>
  )
}
/** The same filter shown directly under the column header. */
export function SelectFloatingFilter({ model, onModelChange, filterParams, column }: CustomFloatingFilterProps<unknown>) {
  const options = ((filterParams as { options?: string[] } | undefined)?.options) ?? []
  const v = (model as string | null) ?? ''
  return (
    <div className={`ff ff-select${v ? ' on' : ''}`}>
      <select value={v} onChange={e => onModelChange(e.target.value || null)} aria-label={`Filter ${column.getColDef().headerName ?? ''}`}>
        <option value="">All</option>
        {options.map(o => <option key={o}>{o}</option>)}
      </select>
    </div>
  )
}

/** Text search under the header for agTextColumnFilter columns: one box, "contains", with a clear button. The model stays the grid's own text model. */
export function TextFloatingFilter({ model, onModelChange, column }: CustomFloatingFilterProps<unknown>) {
  const current = ((model as { filter?: string } | null)?.filter) ?? ''
  const [text, setText] = useState(current)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => { setText(current) }, [current])
  function change(v: string) {
    setText(v)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => onModelChange(v.trim() ? { filterType: 'text', type: 'contains', filter: v.trim() } : null), 300)
  }
  return (
    <div className={`ff ff-text${text ? ' on' : ''}`}>
      <Icon name="search" size={14} />
      <input value={text} onChange={e => change(e.target.value)} placeholder="Search" aria-label={`Search ${column.getColDef().headerName ?? ''}`} />
      {text && <button className="ff-clear" onClick={() => { setText(''); window.clearTimeout(timer.current); onModelChange(null) }} aria-label="Clear">×</button>}
    </div>
  )
}

/** Number box under the header: "5", ">10", "<3" or ">=2". Saves the grid's own number model, so no operator button is needed. */
const NUM_OPS: [string, string][] = [['>=', 'greaterThanOrEqual'], ['<=', 'lessThanOrEqual'], ['>', 'greaterThan'], ['<', 'lessThan'], ['=', 'equals']]
export function NumberFloatingFilter({ model, onModelChange, column }: CustomFloatingFilterProps<unknown>) {
  const m = model as { type?: string; filter?: number } | null
  const shown = m?.filter == null ? '' : `${NUM_OPS.find(o => o[1] === m.type && o[0] !== '=')?.[0] ?? ''}${m.filter}`
  const [text, setText] = useState(shown)
  const [bad, setBad] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => { setText(shown) }, [shown])
  function change(v: string) {
    setText(v)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      const s = v.replace(/\s/g, '')
      if (!s) { setBad(false); onModelChange(null); return }
      const op = NUM_OPS.find(o => s.startsWith(o[0]))
      const n = Number(op ? s.slice(op[0].length) : s)
      if (Number.isNaN(n)) { setBad(true); return }
      setBad(false)
      onModelChange({ filterType: 'number', type: op ? op[1] : 'equals', filter: n })
    }, 300)
  }
  return (
    <div className={`ff ff-num${text && !bad ? ' on' : ''}${bad ? ' bad' : ''}`}>
      <input value={text} onChange={e => change(e.target.value)} placeholder="" inputMode="decimal" title="A number, or >10, <5, >=2"
        aria-label={`Filter ${column.getColDef().headerName ?? ''} (number, or >10, <5)`} />
    </div>
  )
}

/** Date filter with plain choices (today, last 7 days...) instead of a calendar box. The model is the choice. */
export const DATE_PRESETS: [string, string][] = [['today', 'Today'], ['24h', 'Last 24 hours'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['older30', 'Older than 30 days']]
function since(preset: string): [number, number] {
  const now = Date.now()
  const startOfDay = new Date(); startOfDay.setHours(0, 0, 0, 0)
  switch (preset) {
    case 'today': return [startOfDay.getTime(), Infinity]
    case '24h': return [now - 864e5, Infinity]
    case '7d': return [now - 7 * 864e5, Infinity]
    case '30d': return [now - 30 * 864e5, Infinity]
    case 'older30': return [-Infinity, now - 30 * 864e5]
    default: return [-Infinity, Infinity]
  }
}
const toTime = (v: unknown) => { if (!v) return NaN; const s = String(v); return new Date(s.endsWith('Z') || s.includes('+') ? s : s + 'Z').getTime() }
export function DateFilter({ model, onModelChange, getValue }: CustomFilterProps<unknown, unknown, string | null>) {
  useGridFilter({
    doesFilterPass: ({ node }) => {
      if (!model) return true
      const t = toTime(getValue(node)); if (Number.isNaN(t)) return false
      const [a, b] = since(model)
      return t >= a && t < b
    },
  })
  return (
    <div style={{ padding: 12, minWidth: 200 }}>
      <select value={model ?? ''} onChange={e => onModelChange(e.target.value || null)} aria-label="Filter by date">
        <option value="">Any time</option>
        {DATE_PRESETS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
    </div>
  )
}
export function DateFloatingFilter({ model, onModelChange, column }: CustomFloatingFilterProps<unknown>) {
  const v = (model as string | null) ?? ''
  return (
    <div className={`ff ff-select${v ? ' on' : ''}`}>
      <select value={v} onChange={e => onModelChange(e.target.value || null)} aria-label={`Filter ${column.getColDef().headerName ?? ''} by date`} title="Any time">
        <option value="">Any</option>
        {DATE_PRESETS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
    </div>
  )
}
