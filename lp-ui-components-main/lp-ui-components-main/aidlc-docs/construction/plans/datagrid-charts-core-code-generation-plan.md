# Code Generation Plan — `datagrid-charts-core`

**Single source of truth for Code Generation of this unit.**

| Item | Value |
|---|---|
| Unit | `datagrid-charts-core` — FR-01, 02, 03, 04, 05, 06, 07, 10, 14 |
| Design | `aidlc-docs/construction/datagrid-charts-core/functional-design/` (BR-01..BR-42, E1..E7, P1..P6) |
| Workspace root | `d:\Procurement-github\common ui repo\lp-ui-components` (brownfield — modify in place) |
| Code location | `src/components/molecules/DataGrid/` (+ `charts/` subfolder), `src/index.ts` |
| Depends on | Nothing (first unit). Unit 2 extends `DataGridChartsConfig` and the resolver |
| Data / API / DB | None — client-side library, no persistence, no endpoints, no migrations |
| Version | Unchanged here; `0.3.0` bump + CHANGELOG release entry in Unit 2 (single release, Q3 = A) |

## Steps

### Business logic
- [x] **Step 1** — Create `charts/chartTypes.ts`: allowlist grouped by AG Grid chart group (E4), alias map, `normalizeChartType()`, `buildChartGroupsDef()`. *(FR-02, BR-03, BR-12)*
- [x] **Step 2** — Create `charts/resolveChartOptions.ts`: pure resolver returning `ResolvedCharts` (E5) with `ChartGridOptions` (E6), issues and signature. *(FR-01, 02, 05, 06, 07; BR-01..BR-08, BR-10, BR-13)*
- [x] **Step 3** — Create `charts/chartTypes.arbitraries.ts` (shared fast-check generators, PBT-07) and `charts/resolveChartOptions.test.ts`: example tests (BR-01, 02, 05, 06, aliases, menu items) + property tests P1–P5 (P6 advisory). *(PBT-02, 03, 07, 08)*
- [x] **Step 4** — Create `charts/loadChartModules.ts` (singleton loader, E7: shared promise, sync accessor, retry after failure) and `charts/loadChartModules.test.ts` with a mocked dynamic import (success, shared promise, failure + retry). *(FR-03, 04; BR-20..BR-22, BR-24)*
- [x] **Step 5** — Create `charts/index.ts` internal barrel.

### Component integration
- [x] **Step 6** — `types.ts`: add `DataGridChartType`, `DataGridChartsConfig`, `charts`, `onChartsError` with JSDoc and `@since 0.3.0`. *(E1–E3)*
- [x] **Step 7** — `DataGrid.tsx`: resolve + memoise by signature, log issues once per signature, loader effect with unmount guard, loading state, `key={signature}`, `modules`, chart options before the `gridOptions` spread, prop overrides with dev warning, ref / `gridReady` reset on recreate. Plain path untouched. *(FR-01..07, 10; BR-10, 11, 23..25, 30..32)*
- [x] **Step 8** — `DataGrid.styles.ts`: `.lp-datagrid-charts-loading` using `var(--lp-*)` tokens. *(BR-23)*
- [x] **Step 9** — Create `DataGridCharts.test.tsx` (jsdom): plain grid has no chart modules / context menu; chart grid has IntegratedCharts, CellSelection, ContextMenu; loading state shown then grid; load failure → plain grid + `onChartsError` + `console.error`; inline `charts` object re-render does not recreate; changed chart set recreates and `onGridReady` gets the new API; `gridOptions` wins over resolver output; context menu items; restricted `chartGroupsDef`. *(FR-01..07, 10)*

### Web Component
- [x] **Step 10** — `DataGridWebComponent.ts`: wrap `onChartsError` → dispatch `charts-error` (`bubbles`, `composed`) then user callback; JSDoc tables updated. Add a test for the event. *(FR-14; BR-40, 41)*

### Exports, stories, cleanup
- [x] **Step 11** — Export new public types from `DataGrid/index.ts` (and through `src/index.ts`).
- [x] **Step 12** — Create `DataGridCharts.stories.tsx` (`Molecules/DataGrid/Charts`): Plain grid (off), All chart types, Restricted (Facilities set), License check. Load failure is covered by tests instead of a story (the loader is a page-wide singleton, so a story cannot force a failure without affecting the others). Add a charts story to `DataGridWebComponent.stories.tsx`. *(FR-14, NFR-05; feeds gates G-1, G-2)*
- [x] **Step 13** — Delete `src/components/molecules/DataGrid/__spike__/` (throwaway spike). Record removal in audit.md.

### Verification and summary
- [x] **Step 14** — Run `npx tsc --noEmit`, `npm test`, `npm run build`; inspect `dist/DataGrid.js` for no static `ag-charts-enterprise` import and record the lazy chunk size; grep the diff for TODO / FIXME / console.log / placeholder. *(NFR-01, 02; definition-of-done)*
- [x] **Step 15** — Write `aidlc-docs/construction/datagrid-charts-core/code/code-summary.md`: files created / modified, test results, measured chunk size, gate status (G-1, G-2), known limitations.

## FR traceability

| FR | Steps |
|---|---|
| FR-01 Opt-in config | 2, 6, 7, 9 |
| FR-02 Chart types per grid | 1, 2, 3, 9 |
| FR-03 Per-grid modules | 4, 7, 9 |
| FR-04 Lazy loading, fail-safe | 4, 7, 9, 14 |
| FR-05 `gridOptions` precedence | 2, 7, 9 |
| FR-06 Cell range selection | 2, 7, 9 |
| FR-07 Chart Range menu | 2, 9, 12 |
| FR-10 Charts follow filters | AG Grid built-in; verified manually in step 12 stories |
| FR-14 Web Component parity | 10, 12 |

## Approval gates for this unit

- G-1 Chart window, panels and menu styled inside `<lp-data-grid>` — UNVERIFIED (manual, Storybook)
- G-2 No license warning / watermark with the key set — UNVERIFIED (manual, needs `.env`)

