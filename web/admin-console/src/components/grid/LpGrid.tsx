import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AllCommunityModule, ModuleRegistry, type ColDef, type GridApi, type GridReadyEvent, type IDatasource } from 'ag-grid-community'
import { AgGridReact } from 'ag-grid-react'
import { Icon } from '../Icon'
import { actionsCol, type RowAction } from './columns'
import { DENSITY, DENSITY_LABEL, SELECTION_COLUMN_WIDTH, createGridTheme, type Density } from './theme'

ModuleRegistry.registerModules([AllCommunityModule])

export interface RemoteQuery { start: number; end: number; sortKey?: string; sortDir?: 'asc' | 'desc'; filters: Record<string, string> }
export interface RemoteResult<T> { rows: T[]; total: number }

interface Props<T> {
  columns: ColDef<T>[]
  /** Local mode: all rows are in the browser and the grid sorts, filters and pages them. */
  rows?: T[]
  /** Remote mode: the grid asks for one block of rows at a time and the server sorts, filters and pages. */
  fetchRows?: (q: RemoteQuery) => Promise<RemoteResult<T>>
  /** Remote mode: when this value changes the grid goes back to page 1 and reloads. */
  queryKey?: string
  /** Remote mode: reload every n milliseconds while nothing is selected. */
  pollMs?: number
  rowId: (r: T) => string
  loading?: boolean
  showFilters?: boolean
  onRowClick?: (r: T) => void
  selectable?: boolean
  onSelectionChange?: (ids: string[]) => void
  rowActions?: (r: T) => RowAction<T>[]
  empty?: { title?: string; text?: string }
  storageKey: string
  pageSize?: number
  defaultDensity?: Density
  onError?: (message: string) => void
  /** Remote mode: reload now when this number changes. */
  reloadToken?: number
  /** Show the search box, row count and buttons above the grid (default on). */
  toolbar?: boolean
  searchPlaceholder?: string
  /** Remote mode: the toolbar Refresh button also calls this. */
  onRefresh?: () => void
  /** Extra buttons on the right of the toolbar. */
  actions?: React.ReactNode
}

/** Shared by every grid. Kept outside the component: a new object on each render makes AG Grid rebuild its columns. */
const DEFAULT_COL: ColDef = {
  resizable: true, sortable: true, suppressHeaderMenuButton: false, minWidth: 90,
  // filters live in the row under the header, so the header itself stays clean (no funnel icon per column)
  suppressHeaderFilterButton: true,
  // long text is cut off in the cell, so show all of it on hover
  tooltipValueGetter: x => {
    const s = typeof x.valueFormatted === 'string' ? x.valueFormatted : typeof x.value === 'string' ? x.value : ''
    return s.length > 28 ? s : undefined
  },
}

function EmptyOverlay(p: { title?: string; text?: string }) {
  return <div className="lp-empty"><strong>{p.title ?? 'Nothing to show'}</strong>{p.text && <span>{p.text}</span>}</div>
}

export function LpGrid<T>(p: Props<T>) {
  const apiRef = useRef<GridApi<T> | null>(null)
  const remote = !!p.fetchRows
  const fetchRef = useRef(p.fetchRows); fetchRef.current = p.fetchRows
  const errRef = useRef(p.onError); errRef.current = p.onError
  const selCount = useRef(0)
  const [density, setDensity] = useState<Density>(() => (localStorage.getItem('nb.density') as Density) || p.defaultDensity || 'comfortable')
  const [panel, setPanel] = useState(false)
  const [cols, setCols] = useState<{ id: string; name: string; visible: boolean }[]>([])
  const [quick, setQuick] = useState('')
  const [count, setCount] = useState<{ shown: number; total: number }>({ shown: 0, total: 0 })
  const [filterCount, setFilterCount] = useState(0)
  const [narrow, setNarrow] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const autoHidden = useRef<string[]>([])
  const showToolbar = p.toolbar ?? true
  const theme = useMemo(() => createGridTheme(density), [density])
  const d = DENSITY[density]
  const stateKey = 'lpgrid.' + p.storageKey
  const hasActions = !!p.rowActions

  const columnDefs = useMemo(() => {
    const show = p.showFilters ?? true
    // every filter is complete in the row under the header (search box, drop-down, number with > or <), so no funnel buttons
    const defs: ColDef<T>[] = p.columns.map(c => ({ ...c, floatingFilter: show && !!c.filter, suppressFloatingFilterButton: true }))
    if (hasActions) defs.push(actionsCol<T>())
    return defs
  }, [p.columns, p.showFilters, hasActions])

  const datasource = useMemo<IDatasource | undefined>(() => {
    if (!remote) return undefined
    return {
      getRows: async params => {
        try {
          const sort = params.sortModel?.[0]
          const filters: Record<string, string> = {}
          for (const [k, v] of Object.entries(params.filterModel ?? {})) filters[k] = typeof v === 'string' ? v : String((v as { filter?: unknown }).filter ?? '')
          const r = await fetchRef.current!({ start: params.startRow, end: params.endRow, sortKey: sort?.colId, sortDir: sort?.sort as 'asc' | 'desc' | undefined, filters })
          params.successCallback(r.rows, r.total)
          if (r.total === 0) apiRef.current?.showNoRowsOverlay(); else apiRef.current?.hideOverlay()
        } catch (e) {
          params.failCallback()
          errRef.current?.((e as Error).message)
        }
      },
    }
  }, [remote])

  // new query (tab change, outside filters): back to the first page and reload
  const firstRun = useRef(true)
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return }
    const api = apiRef.current
    if (!api || !remote) return
    api.deselectAll()
    api.paginationGoToFirstPage()
    api.refreshInfiniteCache()
  }, [p.queryKey, remote])

  const tokenRun = useRef(true)
  useEffect(() => {
    if (tokenRun.current) { tokenRun.current = false; return }
    if (remote) apiRef.current?.refreshInfiniteCache()
  }, [p.reloadToken, remote])

  useEffect(() => {
    if (!remote || !p.pollMs) return
    const t = setInterval(() => { if (!document.hidden && selCount.current === 0) apiRef.current?.refreshInfiniteCache() }, p.pollMs)
    return () => clearInterval(t)
  }, [remote, p.pollMs])

  // local mode: loading overlay and empty state follow the data
  useEffect(() => {
    const api = apiRef.current
    if (!api || remote) return
    api.setGridOption('loading', !!p.loading)
  }, [p.loading, remote])

  const saveState = useCallback(() => {
    const api = apiRef.current
    if (!api) return
    // columns hidden only to fit a narrow screen are saved as visible
    const hidden = new Set(autoHidden.current)
    localStorage.setItem(stateKey, JSON.stringify(api.getColumnState().map(s => (hidden.has(s.colId) ? { ...s, hide: false } : s))))
  }, [stateKey])

  const refreshColumnList = useCallback(() => {
    const api = apiRef.current
    if (!api) return
    setCols((api.getColumns() ?? [])
      .filter(c => c.getColId() !== 'actions' && !c.getColId().startsWith('ag-Grid'))
      .map(c => ({ id: c.getColId(), name: api.getDisplayNameForColumn(c, 'header') || c.getColId(), visible: c.isVisible() })))
  }, [])

  const onReady = (e: GridReadyEvent<T>) => {
    apiRef.current = e.api
    try {
      const raw = localStorage.getItem(stateKey)
      if (raw) e.api.applyColumnState({ state: JSON.parse(raw), applyOrder: true })
    } catch { /* ignore a state saved by an older version */ }
    refreshColumnList()
    updateCounts()
    applyNarrow(narrowRef.current)
  }

  const updateCounts = useCallback(() => {
    const api = apiRef.current
    if (!api) return
    let shown = api.getDisplayedRowCount(), total = shown
    if (!remote) { total = 0; api.forEachNode(() => { total++ }) }
    // only re-render when the numbers change; this runs on every model update
    setCount(c => (c.shown === shown && c.total === total ? c : { shown, total }))
    setFilterCount(Object.keys(api.getFilterModel() ?? {}).length)
  }, [remote])

  // narrow screens: keep the first columns, hide the rest until there is room again (not saved)
  const narrowRef = useRef(false)
  const applyNarrow = useCallback((on: boolean) => {
    const api = apiRef.current
    if (!api) return
    if (on) {
      const visible = (api.getColumns() ?? []).filter(c => c.isVisible() && c.getColId() !== 'actions' && !c.getColId().startsWith('ag-Grid'))
      // keep the name column and the status, then fill up to the room there is
      const room = p.selectable ? 2 : 3
      const isStatus = (id: string) => /status|state|^ok$/i.test(id)
      const keep = new Set<string>()
      if (visible[0]) keep.add(visible[0].getColId())
      for (const c of visible) if (keep.size < room && isStatus(c.getColId())) keep.add(c.getColId())
      for (const c of visible) if (keep.size < room) keep.add(c.getColId())
      const hide = visible.map(c => c.getColId()).filter(id => !keep.has(id))
      autoHidden.current = hide
      if (hide.length) api.setColumnsVisible(hide, false)
    } else if (autoHidden.current.length) {
      api.setColumnsVisible(autoHidden.current, true)
      autoHidden.current = []
    }
    api.sizeColumnsToFit()
  }, [p.selectable])
  useEffect(() => {
    const el = wrapRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => {
      const n = e.contentRect.width < 720
      if (n !== narrowRef.current) { narrowRef.current = n; setNarrow(n); applyNarrow(n) }
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [applyNarrow])
  useEffect(() => { if (!remote) apiRef.current?.setGridOption('quickFilterText', quick) }, [quick, remote])
  const refresh = () => { if (remote) apiRef.current?.refreshInfiniteCache(); p.onRefresh?.() }

  const setDensityPersist = (x: Density) => { setDensity(x); localStorage.setItem('nb.density', x) }

  return (
    <div className={`lpgrid ${narrow ? 'narrow' : ''}`} ref={wrapRef}>
      {showToolbar && (
        <div className="lpgrid-toolbar">
          {!remote && (
            <div className="lpgrid-search">
              <Icon name="search" size={16} />
              <input value={quick} onChange={e => setQuick(e.target.value)} placeholder={p.searchPlaceholder ?? 'Search this list'} aria-label="Search this list" />
              {quick && <button className="icon-btn" aria-label="Clear search" onClick={() => setQuick('')}>×</button>}
            </div>
          )}
          <span className="lpgrid-count" aria-live="polite">
            {remote ? '' : count.shown === count.total ? `${count.total} ${count.total === 1 ? 'row' : 'rows'}` : `${count.shown} of ${count.total} rows`}
          </span>
          {filterCount > 0 && <button className="chip" onClick={() => { apiRef.current?.setFilterModel(null) }}>{filterCount} filter{filterCount > 1 ? 's' : ''} on <span aria-hidden>×</span></button>}
          {narrow && autoHidden.current.length > 0 && <span className="small muted">{autoHidden.current.length} column(s) hidden to fit</span>}
          <span className="grow" />
          {p.actions}
          {(remote || p.onRefresh) && <button className="sm ghost" onClick={refresh} title="Refresh"><Icon name="refresh" size={15} /><span className="hide-narrow">Refresh</span></button>}
          {!remote && <button className="sm ghost" onClick={() => apiRef.current?.exportDataAsCsv({ fileName: p.storageKey + '.csv' })} title="Export to CSV"><Icon name="download" size={15} /><span className="hide-narrow">Export</span></button>}
          <button className={`sm ghost ${panel ? 'on' : ''}`} onClick={() => setPanel(o => !o)} aria-expanded={panel} title="Columns and display options"><Icon name="columns" size={15} /><span className="hide-narrow">Columns</span></button>
        </div>
      )}
      <div className="lpgrid-body">
        <AgGridReact<T>
          theme={theme}
          columnDefs={columnDefs}
          defaultColDef={DEFAULT_COL}
          tooltipShowDelay={600}
          enableCellTextSelection
          ensureDomOrder
          onFilterChanged={updateCounts} onRowDataUpdated={updateCounts} onModelUpdated={updateCounts}
          {...(remote ? { rowModelType: 'infinite' as const, datasource, cacheBlockSize: 100, maxBlocksInCache: 20 } : { rowData: p.rows ?? [] })}
          getRowId={x => p.rowId(x.data)}
          rowHeight={d.rowHeight}
          headerHeight={d.headerHeight}
          floatingFiltersHeight={d.headerHeight}
          pagination
          paginationPageSize={p.pageSize ?? 20}
          paginationPageSizeSelector={[10, 20, 50, 100]}
          paginationPanels={['rowSummary', 'pageSize', 'pageSummary']}
          localeText={{ pageSizeSelectorLabel: 'Rows per page:', ariaPageSizeSelectorLabel: 'Rows per page', to: '–' }}
          rowSelection={p.selectable ? { mode: 'multiRow', checkboxes: true, headerCheckbox: !remote, enableClickSelection: false } : undefined}
          selectionColumnDef={{ width: SELECTION_COLUMN_WIDTH, minWidth: SELECTION_COLUMN_WIDTH, maxWidth: SELECTION_COLUMN_WIDTH, pinned: 'left', resizable: false, sortable: false, suppressHeaderMenuButton: true }}
          noRowsOverlayComponent={EmptyOverlay}
          noRowsOverlayComponentParams={p.empty ?? {}}
          loading={remote ? undefined : !!p.loading}
          context={{ rowActions: p.rowActions }}
          suppressCellFocus={false}
          animateRows={false}
          onGridReady={onReady}
          onCellClicked={e => {
            const id = e.column.getColId()
            if (!p.onRowClick || !e.data || id === 'actions' || id.startsWith('ag-Grid')) return
            if ((e.event?.target as HTMLElement | undefined)?.closest?.('button, a, input, select')) return
            p.onRowClick(e.data)
          }}
          onSelectionChanged={e => {
            const rows = e.api.getSelectedRows()
            selCount.current = rows.length
            p.onSelectionChange?.(rows.map(p.rowId))
          }}
          onColumnMoved={saveState} onColumnResized={e => e.finished && saveState()} onColumnVisible={() => { saveState(); refreshColumnList() }}
          onColumnPinned={saveState} onSortChanged={saveState}
        />
      </div>
      {!showToolbar && <button className="cols-tab" onClick={() => setPanel(o => !o)} aria-expanded={panel} aria-label="Columns and display options"><Icon name="columns" size={15} /><span>Columns</span></button>}
      {panel && (
        <div className={`cols-panel ${showToolbar ? 'under-toolbar' : ''}`}>
          <div className="row between"><strong>Columns</strong><button className="icon-btn" aria-label="Close" onClick={() => setPanel(false)}>×</button></div>
          {cols.map(c => (
            <label key={c.id} className="check"><input type="checkbox" checked={c.visible} onChange={e => apiRef.current?.setColumnsVisible([c.id], e.target.checked)} /> {c.name}</label>
          ))}
          <hr />
          <strong>Row density</strong>
          <div className="seg" role="group" aria-label="Row density">
            {(Object.keys(DENSITY) as Density[]).map(x => <button key={x} className={density === x ? 'on' : ''} onClick={() => setDensityPersist(x)}>{DENSITY_LABEL[x]}</button>)}
          </div>
          <hr />
          <button className="sm" onClick={() => { apiRef.current?.resetColumnState(); localStorage.removeItem(stateKey); refreshColumnList() }}>Reset columns</button>
          <button className="sm" onClick={() => { apiRef.current?.setFilterModel(null); }}>Clear filters</button>
        </div>
      )}
    </div>
  )
}
