import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Icon } from './Icon'

export interface Col<T> {
  key: string
  header: string
  width?: number
  render: (r: T) => ReactNode
  /** value used for sorting (local mode) */
  sort?: (r: T) => string | number | null | undefined
  /** plain text used by the filter box (local mode) */
  text?: (r: T) => string
  filter?: 'text' | { options: string[] }
  align?: 'right'
  hidden?: boolean
}

export interface GridState {
  page: number
  size: number
  sortKey: string | null
  sortDir: 'asc' | 'desc'
  filters: Record<string, string>
}

export const initialGrid = (size = 20): GridState => ({ page: 1, size, sortKey: null, sortDir: 'asc', filters: {} })

interface Props<T> {
  columns: Col<T>[]
  rows: T[]
  rowKey: (r: T) => string
  onRowClick?: (r: T) => void
  selectable?: boolean
  selected?: Set<string>
  onSelect?: (s: Set<string>) => void
  showFilters?: boolean
  pageSizes?: number[]
  empty?: string
  loading?: boolean
  /** Server-side mode: rows are already the current page. */
  remote?: { total: number; state: GridState; onState: (s: GridState) => void }
  defaultSize?: number
  storageKey?: string
}

export function DataGrid<T>(p: Props<T>) {
  const sizes = p.pageSizes ?? [10, 20, 50, 100]
  const [local, setLocal] = useState<GridState>(initialGrid(p.defaultSize ?? 20))
  const state = p.remote?.state ?? local
  const setState = (s: GridState) => (p.remote ? p.remote.onState(s) : setLocal(s))
  const [menu, setMenu] = useState<string | null>(null)
  const [colsOpen, setColsOpen] = useState(false)
  const [hidden, setHidden] = useState<Set<string>>(() => {
    try { const raw = p.storageKey && localStorage.getItem('grid.' + p.storageKey); return new Set<string>(raw ? JSON.parse(raw) : p.columns.filter(c => c.hidden).map(c => c.key)) } catch { return new Set() }
  })
  useEffect(() => { if (p.storageKey) localStorage.setItem('grid.' + p.storageKey, JSON.stringify([...hidden])) }, [hidden, p.storageKey])
  useEffect(() => {
    const close = () => setMenu(null)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [])

  // text filters are typed locally and applied after a short pause, so a server is not asked on every key
  const [typed, setTyped] = useState<Record<string, string>>(state.filters)
  const timer = useRef<number | undefined>(undefined)
  const setFilter = (key: string, value: string, immediate = false) => {
    setTyped(t => ({ ...t, [key]: value }))
    window.clearTimeout(timer.current)
    const apply = () => setState({ ...state, page: 1, filters: { ...state.filters, [key]: value } })
    if (immediate || !p.remote) apply(); else timer.current = window.setTimeout(apply, 350)
  }

  const visible = p.columns.filter(c => !hidden.has(c.key))

  const processed = useMemo(() => {
    if (p.remote) return { rows: p.rows, total: p.remote.total }
    let r = p.rows
    for (const [k, v] of Object.entries(state.filters)) {
      if (!v) continue
      const col = p.columns.find(c => c.key === k)
      if (!col) continue
      const needle = v.toLowerCase()
      const isSelect = col.filter && col.filter !== 'text'
      r = r.filter(row => {
        const t = (col.text?.(row) ?? String(col.sort?.(row) ?? '')).toLowerCase()
        return isSelect ? t === needle : t.includes(needle)
      })
    }
    if (state.sortKey) {
      const col = p.columns.find(c => c.key === state.sortKey)
      if (col?.sort) {
        const dir = state.sortDir === 'asc' ? 1 : -1
        r = [...r].sort((a, b) => {
          const x = col.sort!(a) ?? '', y = col.sort!(b) ?? ''
          return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * dir
        })
      }
    }
    return { rows: r, total: r.length }
  }, [p.rows, p.columns, p.remote, state])

  const pages = Math.max(1, Math.ceil(processed.total / state.size))
  const page = Math.min(state.page, pages)
  const pageRows = p.remote ? processed.rows : processed.rows.slice((page - 1) * state.size, page * state.size)
  const from = processed.total === 0 ? 0 : (page - 1) * state.size + 1
  const to = Math.min(page * state.size, processed.total)

  const sortBy = (key: string, dir: 'asc' | 'desc') => setState({ ...state, sortKey: key, sortDir: dir, page: 1 })
  const clickHeader = (c: Col<T>) => {
    if (!c.sort && !p.remote) return
    sortBy(c.key, state.sortKey === c.key && state.sortDir === 'asc' ? 'desc' : 'asc')
  }

  const sel = p.selected ?? new Set<string>()
  const allOnPage = pageRows.length > 0 && pageRows.every(r => sel.has(p.rowKey(r)))
  const toggleAll = () => {
    const n = new Set(sel)
    pageRows.forEach(r => (allOnPage ? n.delete(p.rowKey(r)) : n.add(p.rowKey(r))))
    p.onSelect?.(n)
  }
  const toggleOne = (k: string) => { const n = new Set(sel); n.has(k) ? n.delete(k) : n.add(k); p.onSelect?.(n) }

  const nav = (n: number) => setState({ ...state, page: Math.min(Math.max(1, n), pages) })

  return (
    <div className="grid-wrap">
      <div className="grid-main">
        <div className="grid-scroll">
          <table className="grid">
            <thead>
              <tr>
                {p.selectable && <th className="chk"><input type="checkbox" checked={allOnPage} onChange={toggleAll} aria-label="Select all on this page" /></th>}
                {visible.map(c => (
                  <th key={c.key} style={{ width: c.width, minWidth: c.width }} className={c.align === 'right' ? 'num' : ''}>
                    <div className="th">
                      <button className="th-label" onClick={() => clickHeader(c)} disabled={!c.sort && !p.remote}>
                        {c.header}
                        {state.sortKey === c.key && <Icon name={state.sortDir === 'asc' ? 'sortUp' : 'sortDown'} size={13} />}
                      </button>
                      <button className="kebab" aria-label={`${c.header} options`} onClick={e => { e.stopPropagation(); setMenu(menu === c.key ? null : c.key) }}><Icon name="kebab" size={16} /></button>
                      {menu === c.key && (
                        <div className="menu" onClick={e => e.stopPropagation()}>
                          {(c.sort || p.remote) && <><button onClick={() => { sortBy(c.key, 'asc'); setMenu(null) }}>Sort ascending</button>
                            <button onClick={() => { sortBy(c.key, 'desc'); setMenu(null) }}>Sort descending</button></>}
                          {state.sortKey === c.key && <button onClick={() => { setState({ ...state, sortKey: null }); setMenu(null) }}>Clear sort</button>}
                          <button onClick={() => { setHidden(h => new Set(h).add(c.key)); setMenu(null) }}>Hide column</button>
                        </div>
                      )}
                    </div>
                  </th>
                ))}
              </tr>
              {p.showFilters !== false && (
                <tr className="filters">
                  {p.selectable && <th />}
                  {visible.map(c => (
                    <th key={c.key}>
                      {c.filter === 'text' && (
                        <div className="fbox"><input placeholder="Search…" value={typed[c.key] ?? ''} onChange={e => setFilter(c.key, e.target.value)} aria-label={`Filter ${c.header}`} /><Icon name="filter" size={14} /></div>
                      )}
                      {c.filter && c.filter !== 'text' && (
                        <select value={typed[c.key] ?? ''} onChange={e => setFilter(c.key, e.target.value, true)} aria-label={`Filter ${c.header}`}>
                          <option value="">All</option>
                          {c.filter.options.map(o => <option key={o}>{o}</option>)}
                        </select>
                      )}
                    </th>
                  ))}
                </tr>
              )}
            </thead>
            <tbody>
              {pageRows.map(r => {
                const k = p.rowKey(r)
                return (
                  <tr key={k} className={`${p.onRowClick ? 'click' : ''} ${sel.has(k) ? 'selected' : ''}`} onClick={() => p.onRowClick?.(r)}>
                    {p.selectable && <td className="chk" onClick={e => e.stopPropagation()}><input type="checkbox" checked={sel.has(k)} onChange={() => toggleOne(k)} aria-label="Select row" /></td>}
                    {visible.map(c => <td key={c.key} className={c.align === 'right' ? 'num' : ''}>{c.render(r)}</td>)}
                  </tr>
                )
              })}
              {pageRows.length === 0 && (
                <tr><td colSpan={visible.length + (p.selectable ? 1 : 0)} className="empty">{p.loading ? 'Loading…' : p.empty ?? 'Nothing to show.'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <button className="cols-tab" onClick={() => setColsOpen(o => !o)} aria-expanded={colsOpen}><Icon name="columns" size={15} /><span>Columns</span></button>
        {colsOpen && (
          <div className="cols-panel">
            <strong>Columns</strong>
            {p.columns.map(c => (
              <label key={c.key} className="check"><input type="checkbox" checked={!hidden.has(c.key)} onChange={e => setHidden(h => { const n = new Set(h); e.target.checked ? n.delete(c.key) : n.add(c.key); return n })} /> {c.header}</label>
            ))}
          </div>
        )}
      </div>
      <div className="grid-foot">
        <span>Showing {from} – {to} of {processed.total}</span>
        <span className="grow" />
        <label className="rpp">Rows per page:
          <select value={state.size} onChange={e => setState({ ...state, size: Number(e.target.value), page: 1 })}>{sizes.map(s => <option key={s}>{s}</option>)}</select>
        </label>
        <div className="pager">
          <button onClick={() => nav(1)} disabled={page <= 1} aria-label="First page"><Icon name="chevronsLeft" size={15} /></button>
          <button onClick={() => nav(page - 1)} disabled={page <= 1} aria-label="Previous page"><Icon name="chevronLeft" size={15} /></button>
          <span className="pageno">{page} / {pages}</span>
          <button onClick={() => nav(page + 1)} disabled={page >= pages} aria-label="Next page"><Icon name="chevronRight" size={15} /></button>
          <button onClick={() => nav(pages)} disabled={page >= pages} aria-label="Last page"><Icon name="chevronsRight" size={15} /></button>
        </div>
      </div>
    </div>
  )
}

export interface TabDef { key: string; label: string; count?: number | null }

export function Tabs({ tabs, active, onChange, onToggleFilters, filtersOn, right }: {
  tabs: TabDef[]; active: string; onChange: (k: string) => void; onToggleFilters?: () => void; filtersOn?: boolean; right?: ReactNode
}) {
  return (
    <div className="ptabs">
      {tabs.map((t, i) => (
        <span key={t.key} className="ptab-wrap">
          <button className={`ptab ${active === t.key ? 'active' : ''}`} onClick={() => onChange(t.key)}>
            {t.label}{t.count != null && <span className="count">{t.count}</span>}
          </button>
          {i === 0 && onToggleFilters && <button className={`funnel ${filtersOn ? 'on' : ''}`} onClick={onToggleFilters} aria-label="Show or hide column filters" title="Column filters"><Icon name="filter" size={17} /></button>}
        </span>
      ))}
      <span className="grow" />
      {right}
    </div>
  )
}
