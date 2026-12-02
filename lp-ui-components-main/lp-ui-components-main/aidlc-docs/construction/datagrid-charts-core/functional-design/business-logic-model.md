# Business Logic Model — `datagrid-charts-core`

## 1. Render pipeline

```
props.charts --> resolveChartOptions() (pure) --> ResolvedCharts
                                                       |
                                                       v
  status = off --> plain grid path (unchanged)
  status = on  --> getLoadedChartModules()
                     ready   --> chart grid
                     not yet --> loading state + loadChartModules()
                                   resolves --> re-render --> chart grid
                                   rejects  --> plain grid + error (BR-24)
```

Text alternative: DataGrid resolves `charts` with a pure function. If charts are off, nothing changes. If on, it asks
the loader for modules; when they are already loaded it renders the chart grid at once, otherwise it shows the loading
state, waits for the dynamic import, then renders the chart grid. A failed import falls back to the plain grid.

## 2. Resolver — `resolveChartOptions(charts)`

1. If `charts` is `undefined`, `null` or `false` → `off`, no issues.
2. If `charts` is `true` → treat as `{}`.
3. If `charts` is not a plain object → `off`, issue `invalid-config`.
4. If `chartTypes` is `undefined` → allowed = full allowlist.
5. If `chartTypes` is not an array → `off`, issue `invalid-config`.
6. For each entry: normalise alias; keep if in allowlist, else issue `unknown-chart-type`.
7. De-duplicate and sort by allowlist order.
8. If nothing remains → `off`, issue `no-valid-chart-types`.
9. Build `chartGroupsDef` from the allowed ids (non-empty groups only), and return `on` with E6 options and
   `signature = 'charts:' + ids.join(',')`.

## 3. Loader — `loadChartModules()` / `getLoadedChartModules()`

- `getLoadedChartModules()` returns `Module[]` when state is `ready`, otherwise `null`. Synchronous.
- `loadChartModules()` returns the shared promise. On first call it runs
  `Promise.all([import('ag-grid-enterprise'), import('ag-charts-enterprise')])` and builds the module set (E7).
  On rejection the state becomes `failed` and the cached promise is cleared, so the next call retries.
- `ag-grid-enterprise` is already part of the DataGrid bundle; only `ag-charts-enterprise` is expected to land in the
  lazy chunk. Measured in Build and Test (NFR-02).

## 4. DataGrid integration

- Compute `resolved` every render (cheap, pure); memoise by `signature` so a new inline `charts` object does not
  change identity (BR-32).
- Local state `chartModules: Module[] | null` initialised from `getLoadedChartModules()`; `chartsFailed: boolean`.
- Effect keyed on `signature`: when `on` and modules missing, call `loadChartModules()`; on resolve set modules (if
  still mounted); on reject set `chartsFailed`, log, call `onChartsError`.
- `effectiveOn = resolved.status === 'on' && !chartsFailed`.
- Render:
  - `effectiveOn && !chartModules` → loading state container (BR-23).
  - `effectiveOn && chartModules` → `AgGridReact` with `key={signature}`, `modules={chartModules}`, chart options
    placed before `{...gridOptionsForGrid}`; `suppressCellFocus` / `enableCellTextSelection` overridden (BR-11).
  - otherwise → existing render, `key="charts:off"`.
- Signature change → key change → AG Grid recreated; refs and `gridReady` reset (BR-31).
- `issues` are logged once per signature (dev warning / error per BR-07).

## 5. Context menu

`getContextMenuItems` returns `['copy', 'copyWithHeaders', 'separator', 'chartRange', 'export']`. AG Grid builds the
Chart Range submenu from `chartGroupsDef`. Copy uses ClipboardModule; Export uses the already-registered CSV and Excel
export modules.

## 6. Web Component flow

`el.config = { ..., charts: { chartTypes: [...] }, onChartsError }` → the wrapper strips `onChartsError`, wraps it to
dispatch `charts-error`, and renders `DataGrid` inside the shadow root. Chart popups attach to the grid element in the
shadow root; AG Grid theme CSS and AG Charts CSS are injected into that shadow root (source-verified in the spike).

## 7. Testable Properties (PBT — Partial mode)

Generators (PBT-07, shared in `charts/chartTypes.arbitraries.ts`): allowlisted ids, aliases, junk strings, non-string
values, and `charts` values of every shape (`undefined`, booleans, objects with/without `chartTypes`, wrong types).

| # | Property | Category | Rule |
|---|---|---|---|
| P1 | Output `chartTypes` ⊆ allowlist, no duplicates, in allowlist order | Invariant (PBT-03) | BR-03, BR-04 |
| P2 | Flattening `chartGroupsDef` gives exactly the output `chartTypes` | Round-trip (PBT-02) | BR-12 |
| P3 | `signature` is unchanged by shuffling or duplicating the input list | Invariant (PBT-03) | BR-30, BR-32 |
| P4 | Any input that is not a valid config, or yields no valid id, resolves to `off` | Invariant (PBT-03) | BR-05, BR-06 |
| P5 | Resolving is deterministic and does not mutate the input | Invariant (PBT-03) | BR-08 |
| P6 | Every valid id survives: for any subset of the allowlist, output = that subset (normalised) | Oracle (advisory) | BR-03 |

Shrinking and seeds: fast-check defaults (PBT-08). Example-based tests pin BR-01, BR-02, BR-24 and the alias cases
alongside the properties (PBT-10, advisory).

Components with no PBT properties: the loader (I/O, tested with a mocked import), the menu item list (constant), the
Web Component wrapper (DOM integration).
