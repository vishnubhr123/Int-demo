# Frontend Components — `datagrid-charts-core`

## Files

| File | Change |
|---|---|
| `DataGrid/charts/chartTypes.ts` | New — allowlist, aliases, `buildChartGroupsDef()` |
| `DataGrid/charts/resolveChartOptions.ts` | New — pure resolver (E5, E6) |
| `DataGrid/charts/loadChartModules.ts` | New — lazy loader singleton (E7) |
| `DataGrid/charts/index.ts` | New — internal barrel |
| `DataGrid/charts/*.test.ts(x)` + `chartTypes.arbitraries.ts` | New — example + property tests |
| `DataGrid/types.ts` | `DataGridChartType`, `DataGridChartsConfig`, `charts`, `onChartsError` |
| `DataGrid/DataGrid.tsx` | Resolve, load, loading state, key, modules, option merge |
| `DataGrid/DataGrid.styles.ts` | `.lp-datagrid-charts-loading` styles (tokens only) |
| `DataGrid/DataGridWebComponent.ts` | Wrap `onChartsError` → `charts-error` event; JSDoc table |
| `DataGrid/DataGridCharts.stories.tsx` | New — Plain (off), All types, Restricted (Facilities set), Load failure |
| `DataGrid/DataGridWebComponent.stories.tsx` | Add a charts story |
| `DataGrid/index.ts`, `src/index.ts` | Export new public types |
| `DataGrid/__spike__/` | Deleted |

## DataGrid — props and state

| Name | Kind | Purpose |
|---|---|---|
| `charts` | prop | Opt-in config |
| `onChartsError` | prop | Load failure callback |
| `chartModules` | state | `Module[] \| null`, seeded from `getLoadedChartModules()` |
| `chartsFailed` | state | Load failed → fall back to plain grid |

## Loading state (BR-23)

```html
<div class="lp-datagrid-container ..." style="width/height as the grid">
  <div class="lp-datagrid-charts-loading" role="status" aria-live="polite" data-testid="lp-datagrid-charts-loading">
    Loading…
  </div>
</div>
```

Styled with `var(--lp-*)` tokens inside the existing `<style>` block; no inline visual styles, works in Shadow DOM.

## User interaction flows

1. **Chart a selection**: drag (or Shift+click / Shift+arrows) to select cells → right-click → Chart Range → group →
   type → chart window opens over the grid.
2. **Copy**: Ctrl+C or menu Copy / Copy with Headers copies the selected range (text selection is off on chart grids).
3. **Export**: menu Export → CSV / Excel.
4. **Keyboard**: context menu via the context-menu key or Shift+F10 (AG Grid built-in) — verified manually (NFR-05).

## Web Component

| Item | Value |
|---|---|
| Property | `config.charts`, `config.onChartsError` |
| Event | `charts-error` → `{ error }` |
| Attribute | none added (BR-40) |

Angular 6 usage:

```ts
const grid = this.gridRef.nativeElement as LPDataGridElement;
grid.config = {
  rowData, columnDefs,
  charts: { chartTypes: ['bar', 'stackedBar', 'normalizedBar', 'scatter', 'bubble', 'heatmap', 'pie', 'donut'] },
};
grid.addEventListener('charts-error', (e) => console.error((e as CustomEvent).detail.error));
```

## Test ids

| `data-testid` | Element |
|---|---|
| `lp-datagrid-charts-loading` | Loading state while chart modules load |
