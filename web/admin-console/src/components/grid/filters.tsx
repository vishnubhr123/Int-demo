import type { CustomFilterProps, CustomFloatingFilterProps } from 'ag-grid-react'
import { useGridFilter } from 'ag-grid-react'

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
export function SelectFloatingFilter({ model, onModelChange, filterParams }: CustomFloatingFilterProps<unknown>) {
  const options = ((filterParams as { options?: string[] } | undefined)?.options) ?? []
  return (
    <select value={(model as string | null) ?? ''} onChange={e => onModelChange(e.target.value || null)} aria-label="Filter">
      <option value="">All</option>
      {options.map(o => <option key={o}>{o}</option>)}
    </select>
  )
}
