import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
  const theme = useMemo(() => createGridTheme(density), [density])
  const d = DENSITY[density]
  const stateKey = 'lpgrid.' + p.storageKey
  const hasActions = !!p.rowActions

  const columnDefs = useMemo(() => {
    const show = p.showFilters ?? true
    const defs: ColDef<T>[] = p.columns.map(c => ({ ...c, floatingFilter: show && !!c.filter }))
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
    if (api) localStorage.setItem(stateKey, JSON.stringify(api.getColumnState()))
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
  }

  const setDensityPersist = (x: Density) => { setDensity(x); localStorage.setItem('nb.density', x) }

  return (
    <div className="lpgrid">
      <div className="lpgrid-body">
        <AgGridReact<T>
          theme={theme}
          columnDefs={columnDefs}
          defaultColDef={{ resizable: true, sortable: true, suppressHeaderMenuButton: false, minWidth: 90 }}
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
      <button className="cols-tab" onClick={() => setPanel(o => !o)} aria-expanded={panel} aria-label="Columns and display options"><Icon name="columns" size={15} /><span>Columns</span></button>
      {panel && (
        <div className="cols-panel" onMouseLeave={() => undefined}>
          <strong>Columns</strong>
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
          {!remote && <button className="sm" onClick={() => apiRef.current?.exportDataAsCsv({ fileName: p.storageKey + '.csv' })}><Icon name="download" size={14} /> Export to CSV</button>}
          <button className="sm" onClick={() => { apiRef.current?.setFilterModel(null); }}>Clear filters</button>
        </div>
      )}
    </div>
  )
}
