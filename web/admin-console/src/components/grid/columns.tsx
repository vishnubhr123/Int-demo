import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { ColDef, ICellRendererParams } from 'ag-grid-community'
import { Icon } from '../Icon'
import { StatusTag, Tag, TONE } from '../Tag'
import { SelectFilter, SelectFloatingFilter } from './filters'

/** Column builders. They set the filter, alignment and cell look so every grid in the product behaves the same way. */

const textFilter = { filter: 'agTextColumnFilter', filterParams: { filterOptions: ['contains'], maxNumConditions: 1, buttons: [], debounceMs: 300 } } as const

export function textCol<T>(o: ColDef<T>): ColDef<T> {
  return { ...textFilter, flex: 1, minWidth: 120, ...o }
}

export function plainCol<T>(o: ColDef<T>): ColDef<T> {
  return { flex: 1, minWidth: 100, ...o }
}

export function numCol<T>(o: ColDef<T>): ColDef<T> {
  return {
    filter: 'agNumberColumnFilter', filterParams: { filterOptions: ['equals', 'greaterThan', 'lessThan'], maxNumConditions: 1, buttons: [], debounceMs: 300 },
    width: 110, cellClass: 'num', headerClass: 'num', ...o,
  }
}

const dateFmt = (iso?: string | null) => (iso ? new Date(iso.endsWith('Z') || iso.includes('+') ? iso : iso + 'Z').toLocaleString() : '')

export function dateCol<T>(o: ColDef<T> & { remote?: boolean }): ColDef<T> {
  const { remote, ...rest } = o
  return {
    width: 190,
    valueFormatter: p => dateFmt(p.value as string | undefined),
    filter: remote ? false : 'agDateColumnFilter',
    filterParams: {
      buttons: [], maxNumConditions: 1, filterOptions: ['equals', 'greaterThan', 'lessThan'],
      comparator: (filterDate: Date, cell: string) => {
        if (!cell) return -1
        const d = new Date(cell.endsWith('Z') ? cell : cell + 'Z')
        const day = new Date(d.getFullYear(), d.getMonth(), d.getDate())
        return day < filterDate ? -1 : day > filterDate ? 1 : 0
      },
    },
    comparator: (a: string, b: string) => new Date(a ?? 0).getTime() - new Date(b ?? 0).getTime(),
    ...rest,
  }
}

/** Column with a short list of values: a drop-down filter instead of a search box. */
export function selectCol<T>(o: ColDef<T> & { options: string[] }): ColDef<T> {
  const { options, ...rest } = o
  return {
    filter: SelectFilter, filterParams: { options }, floatingFilterComponent: SelectFloatingFilter, floatingFilterComponentParams: { options },
    flex: 1, minWidth: 120, ...rest,
  }
}

/** Status column shown as an outlined tag. */
export function tagCol<T>(o: ColDef<T> & { options: string[]; colors?: Record<string, string> }): ColDef<T> {
  const { options, colors, ...rest } = o
  return selectCol<T>({
    options, width: 150, flex: undefined,
    cellRenderer: (p: ICellRendererParams) => (p.value ? (colors ? <Tag label={String(p.value)} color={colors[String(p.value)] ?? TONE.neutral} /> : <StatusTag status={String(p.value)} />) : null),
    ...rest,
  })
}

/** Name column: bold link with an optional second line. */
export function linkCol<T>(o: ColDef<T> & { onOpen?: (row: T) => void; href?: (row: T) => string; sub?: (row: T) => ReactNode }): ColDef<T> {
  const { onOpen, href, sub, ...rest } = o
  return textCol<T>({
    minWidth: 220,
    cellRenderer: (p: ICellRendererParams<T>) => {
      if (!p.data) return null
      const row = p.data
      const label = String(p.valueFormatted ?? p.value ?? '')
      return (
        <div className="lp-cell-stack">
          {href
            ? <a className="lp-link" href={href(row)} onClick={e => { e.preventDefault(); onOpen?.(row) }}>{label}</a>
            : <button className="lp-link" onClick={() => onOpen?.(row)}>{label}</button>}
          {sub && <span className="lp-sub">{sub(row)}</span>}
        </div>
      )
    },
    ...rest,
  })
}

export interface RowAction<T = unknown> { label: string; icon?: string; onClick: (row: T) => void; danger?: boolean; disabled?: boolean; hidden?: boolean }

function RowActionsCell(p: ICellRendererParams) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const actions: RowAction[] = (p.context?.rowActions?.(p.data) ?? []).filter((a: RowAction) => !a.hidden)
  useEffect(() => {
    if (!pos) return
    const close = () => setPos(null)
    window.addEventListener('click', close); window.addEventListener('scroll', close, true); window.addEventListener('resize', close)
    return () => { window.removeEventListener('click', close); window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close) }
  }, [pos])
  if (!p.data || actions.length === 0) return null
  return (
    <>
      <button className="rowactions-btn" aria-label="Row actions" aria-haspopup="menu" aria-expanded={!!pos}
        onClick={e => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); setPos(pos ? null : { x: Math.max(8, r.right - 190), y: r.bottom + 4 }) }}>
        <Icon name="kebab" size={18} />
      </button>
      {pos && createPortal(
        <div className="popmenu" role="menu" style={{ left: pos.x, top: pos.y }} onClick={e => e.stopPropagation()}>
          {actions.map(a => <button key={a.label} role="menuitem" disabled={a.disabled} className={a.danger ? 'danger' : ''} onClick={() => { setPos(null); a.onClick(p.data) }}>{a.icon && <Icon name={a.icon} size={15} />}{a.label}</button>)}
        </div>, document.body)}
    </>
  )
}

/** Last column with the ⋮ menu. The actions come from the grid's `rowActions` prop. */
export function actionsCol<T>(): ColDef<T> {
  return {
    colId: 'actions', headerName: '', width: 64, minWidth: 64, maxWidth: 64, pinned: 'right', sortable: false, filter: false, resizable: false, suppressMovable: true,
    suppressHeaderMenuButton: true, suppressColumnsToolPanel: true, lockPosition: 'right',
    cellRenderer: RowActionsCell,
  }
}
