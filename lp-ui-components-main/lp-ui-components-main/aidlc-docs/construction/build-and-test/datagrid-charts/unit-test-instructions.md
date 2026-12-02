# Unit Test Instructions — DataGrid Integrated Charts

## Run

```bash
npm test                                                   # whole suite (vitest --run)
npx vitest --run src/components/molecules/DataGrid/charts  # chart logic only (fast)
```

## Chart test files

| File | Kind | Covers |
|---|---|---|
| `charts/resolveChartOptions.test.ts` | Example + **property** (P1–P6, P10) | Config validation, aliases, allowlist, chart groups, menu, themes, signature |
| `charts/chartAllRows.test.ts` | Example + **property** (P7–P9) | Labels, submenu structure, chartable columns, disabled rule, action arguments |
| `charts/selectionAggregation.test.ts` | Example + **property** | Only `true` enables; options and modules |
| `charts/loadChartModules.test.ts` | Example | Shared promise, failure + retry, real dynamic import |
| `DataGridCharts.test.tsx` | Integration (jsdom) | Plain grid parity, per-grid modules, menu, filters, loading, failure, recreation, aggregation |
| `DataGridWebComponentCharts.test.ts` | Integration (jsdom) | `config.charts` in Shadow DOM, `charts-error` event |

Property tests use `fast-check@4.9.0` with default shrinking. On failure fast-check prints the **seed** and the
**shrunk counter-example**; re-run with that seed via `fc.assert(..., { seed, path })` to reproduce (PBT-08).

## Expected result
- 19 files, **231 tests, 0 failures** (measured 2026-10-08, two consecutive runs).

## Known flakiness (pre-existing, not chart-related)
Under full parallel load, timing-based tests in `DataGridSideBar`, `DataGridPagination`, `DataGridColumnState`,
`DataGridColumnPreservation` and `DataGridDefaultColDefStability` can fail intermittently. Reproduced with the chart
changes stashed. Re-run the single file to confirm; investigate if it fails in isolation.

## What jsdom cannot cover
Canvas chart rendering, the visual chart window, theme colours and image download — see the integration / manual
instructions.
