# Integration and Manual Test Instructions — DataGrid Integrated Charts

The two units share one package, so their integration is covered by `DataGridCharts.test.tsx`
(core + extras on the same grid). The scenarios below need a real browser and are the **`0.3.0` release gates**.

## Setup
1. Put the key in `.env`: `VITE_AG_GRID_LICENSE_KEY=...` (never commit it).
2. `npm run storybook` → http://localhost:6006
3. Open the browser devtools console.

## Scenarios

| # | Story | Steps | Expected | Gate / FR |
|---|---|---|---|---|
| M1 | Molecules / DataGrid / Charts → **Plain Grid** | Right-click a cell | Browser's native menu; no AG Grid menu | NFR-01 |
| M2 | Charts → **All Chart Types** | Drag across cells → right-click | Menu: Copy, Copy with Headers, Chart Range, Chart All Rows, Export. Chart Range shows all 12 groups | FR-06, FR-07 |
| M3 | Charts → **Restricted Chart Types** | Select cells → right-click → Chart Range | Only Bar, Pie, X Y (Scatter), Specialized (Heatmap). Same groups in the chart window Settings picker | FR-02 |
| M4 | Charts → Restricted | Open a chart, then filter Region on the grid | Chart updates to the filtered rows | FR-10 |
| M5 | Charts → All Chart Types | Right-click → Chart All Rows → Column → Grouped | Chart of all displayed rows without a selection | FR-08 |
| M6 | Charts → **Chart All Rows Off** | Right-click | Menu matches the product design: Copy, Copy with Headers, Chart Range, Export | FR-08 |
| M7 | Any chart window | Open Settings / Data / Format; change aggregation in Data | Panels open; categories aggregate by Sum / Count / Average / Min / Max | FR-09 |
| M8 | Any chart window | Toolbar menu → Download | PNG / JPEG saved | FR-12 |
| M9 | Any chart window | Settings → theme | Only the LP theme; LP colours (brand blue first) | FR-13 |
| M10 | Charts → **Selection Aggregation** | Select numeric cells | Status bar shows Sum, Average, Count, Min, Max | FR-11 |
| M11 | Charts → **License Check** | Click "Open enterprise-only chart" | Nightingale chart, **no watermark, no licence banner** in console | **G-2** |
| M12 | Web Component → **With Charts** | Select cells → right-click → Chart Range → Bar | Chart window, its panels and the menu are **styled** inside Shadow DOM | **G-1**, FR-14 |
| M13 | Any chart grid | Tab into the grid, Shift+arrows, context-menu key / Shift+F10 | Focus ring visible; range grows; menu opens | NFR-05 |
| M14 | Hybrent Angular 6 app (via `yalc` or a pre-release) | Add `charts: true` to one `<lp-data-grid>` config | Network tab shows the charts chunk loaded once; chart opens; no console errors | **Angular 6**, NFR-03 |

## Recording results
Record each scenario as PASS / FAIL with a screenshot for M11, M12 and M14 in `build-and-test-summary.md`.
