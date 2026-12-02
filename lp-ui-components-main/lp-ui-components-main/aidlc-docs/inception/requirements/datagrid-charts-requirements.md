# DataGrid Integrated Charts — Requirements

**Stage**: INCEPTION → Requirements Analysis (Step 7)
**Date**: 2026-10-08
**Depth**: Standard
**Source**: Jira GRID-116 "FR-13 Charts" (epic GRID-103); this feature covers sub-task GRID-121 (lp-ui-components)
**Answers**: `datagrid-charts-questions.md` — most answers are the AI recommendation, accepted by the user on
2026-10-08 and subject to product review
**Target version**: `0.3.0` (MINOR — additive, opt-in)

---

## 1. Intent Analysis

| Attribute | Value |
|---|---|
| **User request** | Implement AG Grid Integrated Charts in the lp-ui DataGrid, fully configurable so a consumer can use a plain grid or a grid with charts, reusable by Hybrent and Oncare (React and Angular 6) |
| **Request type** | New Feature (enhancement of an existing component) |
| **Scope estimate** | Multiple Components — `DataGrid`, `<lp-data-grid>` Web Component wrapper, build output |
| **Complexity estimate** | Moderate — enterprise module wiring, lazy loading across two bundlers, Shadow DOM popups |

### Primary user flow (from the GRID-116 screenshots)

1. User selects a range of cells in the grid.
2. User right-clicks → **Chart Range** → picks a chart type from the types allowed for that grid.
3. A chart window opens over the grid, built from the selected cells, with Settings / Data / Format panels.

Secondary flow: right-click → **Chart all rows** → charts every row currently displayed, with no selection needed.

---

## 2. Decisions Ledger

| # | Topic | Decision |
|---|---|---|
| Q1 | Scope | lp-ui-components only (GRID-121). Hybrent (GRID-122) and Oncare (GRID-123) are separate, config-only follow-ups |
| Q2 | Analytics FR-13.11–13.13 | Only the status-bar selection aggregation (Sum / Average / Count / Min / Max), opt-in. Calculated Columns deferred |
| Q3 | Personas | Existing `persona:grid-end-user` (chart users) and `persona:ui-consumer-developer` (configuration). No new persona |
| Q4 | Entry points | Built-in Chart Range (primary) + custom "Chart all rows" menu item (secondary) |
| Q5 | Context menu | **Revised 2026-10-08**: fixed LP set — Copy, Copy with Headers, separator, Chart Range, Export (no Cut, Paste, Copy with Group Headers). Consumers may still override through `gridOptions.getContextMenuItems` |
| Q6 | Grouping | Range charts only; category/series picked in the chart Data panel. Pivot charts deferred |
| Q7 | Count on text columns | AG Grid behaviour — text columns are categories; Count via category aggregation |
| Q8 | Export | Chart image download (PNG/JPEG) from the chart window |
| Q9 | Config source | Consumer passes the config; library never fetches admin settings |
| Q10 | Chart type ids | AG Grid's own `ChartType` ids |
| Q11 | Default chart types | All chart types when the consumer does not list any |
| Q12 | Facilities Bar vs Column | Horizontal Bar only — consumer config (GRID-122/123), confirm with product |
| Q13 | Persistence | None — charts are transient |
| Q14 | Chart container | AG Grid's default floating chart window; LP `Modal` only as fallback if the Shadow DOM spike fails |
| Q15 | Theme | LP palette only (derived from existing `LP_CHART_THEME`); no theme switching |
| Q16 | Consumption | React apps import the React component; Angular apps use `<lp-data-grid>` via npm import |
| Q16a/b | Angular | Angular 6 (webpack 4); `<lp-data-grid>` already works there today |
| Q17 | Row model | Server-side / paginated; charting only rows loaded in the browser is acceptable |
| Q18 / 18a | Bundling | Lazy-load chart code; the IIFE script bundle is not used by any consumer |
| Q19 | Verification | Unit tests on configuration mapping + Storybook with manual browser verification |
| Ext | Property-Based Testing | **Partial** (PBT-02, 03, 07, 08, 09 blocking), scoped to the pure chart-options resolver |
| Ext | Security Baseline | **Yes** — all rules blocking where applicable |

---

## 3. Functional Requirements

### Opt-in and configuration

**FR-01 — Opt-in charts configuration** · `persona:ui-consumer-developer`
`DataGrid` accepts a `charts` prop (`boolean | DataGridChartsConfig`). When it is absent or `false`, the grid behaves
exactly as before this feature: no chart modules, no AG Grid context menu, unchanged cell focus and text selection.
The config is plain data (strings, arrays, booleans) so it can be passed from React, from Angular through the Web
Component, or from a consumer's backend.
*Traces*: GRID-116 FR-13.1, FR-13.9, FR-13.10

**FR-02 — Chart types allowed per grid** · `persona:ui-consumer-developer`
`charts.chartTypes` lists the AG Grid `ChartType` ids offered on that grid. The list limits both the Chart Range
context submenu and the chart-type picker inside the chart window. When omitted, every chart type is offered.
Unknown ids are rejected by the TypeScript type and dropped at runtime with a development warning. If no valid type
remains, chart menu items are not shown and a development error is logged.
*Traces*: FR-13.2, FR-13.3, FR-13.14, FR-13.15, FR-13.18

**FR-03 — Chart modules scoped per grid** · `persona:ui-consumer-developer`
Integrated Charts, Cell Selection, Context Menu, Clipboard (and Status Bar when FR-11 is on) are supplied only to
grids that enable them, through the grid's own `modules` prop. The global `ModuleRegistry` list is unchanged, so
plain grids on the same page keep the browser's native right-click menu.
*Traces*: FR-13.10

**FR-04 — Lazy loading** · `persona:ui-consumer-developer`
`ag-charts-enterprise` and the chart modules are loaded with a dynamic import the first time a chart-enabled grid
mounts, then cached for the page. A plain grid never downloads them. While loading, the chart-enabled grid shows its
loading state. If loading fails, the grid still renders and shows its data without charts, the error is logged with
`console.error`, and an optional `onChartsError` callback receives it.
*Traces*: NFR-02

**FR-05 — Consumer escape hatch** · `persona:ui-consumer-developer`
Any AG Grid chart option passed through `gridOptions` (for example `chartToolPanelsDef`, `chartMenuItems`,
`getContextMenuItems`) overrides the defaults set by the library.

### Creating charts

**FR-06 — Cell range selection** · `persona:grid-end-user`
On a chart-enabled grid, users can select a rectangular range of cells by mouse drag, Shift+click and Shift+arrow
keys. The library enables `cellSelection`, turns cell focus on and turns text selection off for that grid only.
*Traces*: FR-13.4

**FR-07 — Chart Range from the context menu** · `persona:grid-end-user`
Right-clicking a chart-enabled grid shows exactly: Copy, Copy with Headers, a separator, Chart Range, Export (Cut, Paste
and Copy with Group Headers are not shown). Chart Range opens a submenu of the allowed chart types (FR-02). Choosing one
opens a chart built from the selected cells. *(Changed 2026-10-08 from AG Grid's full default menu, per user
screenshot.)*
*Traces*: FR-13.1, FR-13.4

**FR-08 — Chart all rows** · `persona:grid-end-user`
The context menu also offers "Chart all rows", with a submenu of the allowed chart types. It charts every row currently
displayed by the grid (after filters and sorting) across the chartable visible columns, without requiring a selection.
It is disabled when the grid has no displayed rows. With server-side or paginated grids, "all rows" means all rows
loaded in the browser (Q17).
*Traces*: FR-13.4, FR-13.6

**FR-09 — Fields and aggregation in the chart window** · `persona:grid-end-user`
The chart window shows the Settings, Data and Format panels. In the Data panel users choose the category and series
columns and can aggregate categories by Sum, Count, Average, Minimum or Maximum. Text columns are offered as
categories, numeric columns as series.
*Traces*: FR-13.5, FR-13.7

**FR-10 — Charts follow filters** · `persona:grid-end-user`
Charts are built only from rows that pass the grid's active filters. Applying or clearing a filter updates a linked
chart.
*Traces*: FR-13.6

**FR-11 — Selection aggregation in the status bar (opt-in)** · `persona:grid-end-user`
When enabled, a status bar below the grid shows Sum, Average, Count, Minimum and Maximum for the selected cells. Numeric
aggregates appear only when the selection contains numbers. This needs cell selection, so enabling it also enables FR-06
on that grid.
*Traces*: FR-13.11, FR-13.12 (partial — product to confirm what else "analytics" covers)

**FR-12 — Chart image export** · `persona:grid-end-user`
The chart window toolbar offers a download of the chart as an image.
*Traces*: FR-13.8

### Presentation and platforms

**FR-13 — LP chart theme** · `persona:grid-end-user`
Charts use an LP theme built from the existing `LP_CHART_THEME` palette and design tokens. It is the only theme
offered; AG Grid's built-in themes are not listed.

**FR-14 — Web Component parity** · `persona:ui-consumer-developer`
`<lp-data-grid>` accepts the same `charts` config through its `config` property. The chart window, its panels and the
context menu render with correct styling when the grid lives inside the Web Component's Shadow DOM, and work in the
Angular 6 consumer.
*Traces*: FR-13.10

**FR-15 — Documentation and stories** · `persona:ui-consumer-developer`
Storybook includes a plain grid (charts off), a grid with all chart types, a grid with a restricted list matching the
Facilities set, a grid with selection aggregation, and a Web Component story. JSDoc on every new prop with `@since 0.3.0`.

---

## 4. Non-Functional Requirements

| ID | Requirement | Verification |
|---|---|---|
| NFR-01 | **No impact on plain grids.** Existing grids behave identically and the `DataGrid` entry does not statically import `ag-charts-enterprise` | Existing test suite passes unchanged; inspect built `dist/DataGrid.js` for no static `ag-charts-enterprise` import |
| NFR-02 | **Performance.** Chart code is one lazy chunk, fetched at most once per page; chunk size recorded in the code summary | Build output; browser network tab |
| NFR-03 | **Compatibility.** `ag-grid-*@36.0.2` with `ag-charts-enterprise@14.0.2` (exact pin); React 18/19; Angular 6 (webpack 4) loads the lazy chunk | `npm ls`; manual check in the Angular 6 app |
| NFR-04 | **License.** No AG Grid or AG Charts license warning or watermark when an enterprise-only chart (e.g. heatmap) renders | Browser console in Storybook with the license key set |
| NFR-05 | **Accessibility.** Range selection and context menu reachable by keyboard (Shift+arrows, context-menu key / Shift+F10); new DOM we add carries `data-testid` and accessible labels | Manual keyboard check; tests |
| NFR-06 | **Testing.** Unit tests for config → AG Grid option mapping; property-based tests for the pure resolver (PBT Partial); Storybook manual verification for canvas rendering, which jsdom cannot draw | `npm test` output; manual verification notes |
| NFR-07 | **Code structure.** Chart logic lives in its own module under `DataGrid/` as a pure resolver plus a small loader; `DataGrid.tsx` only wires the result. Styles follow the project conventions (`<style>` block, `--lp-*` tokens, no `.css` imports) | Code review |
| NFR-08 | **Versioning.** MINOR bump to `0.3.0`; CHANGELOG entry | `package.json`, `CHANGELOG.md` |
| NFR-09 | **Security — supply chain (SECURITY-10).** New dependency exact-pinned, lock file committed; `npm audit` run and results recorded in build-and-test instructions | `package.json`, lock file, build instructions |
| NFR-10 | **Security — fail safe (SECURITY-15).** The lazy import has explicit error handling: no unhandled promise rejection, grid stays usable, error is logged and surfaced through `onChartsError` | Unit test simulating a failed import |
| NFR-11 | **Security — input validation (SECURITY-05).** `charts` config from a consumer backend is validated against an allowlist of AG Grid chart type ids; invalid values are dropped, never passed through | Unit + property tests |

---

## 5. Out of Scope

- Hybrent and Oncare Facility page integration (GRID-122, GRID-123) — config-only, separate runs
- Calculated Columns, pivot charts, row grouping (Q2, Q6)
- Saving and restoring charts (Q13)
- Charting rows not loaded in the browser for server-side grids (Q17)
- Hosting charts in LP `Modal` / `Drawer` unless the Shadow DOM spike fails (Q14)
- Changing the standalone `<lp-chart>` component
- Aligning the direct `ag-charts-community` dependency (`^14.1.0`) with ag-grid's `14.0.2` — deferred by the user

---

## 6. Risks and Open Items

| # | Risk / item | Mitigation |
|---|---|---|
| R1 | AG Grid chart window may render unstyled or outside the Shadow DOM in `<lp-data-grid>` | Spike first in Storybook; fall back to `createChartContainer` + LP `Modal` |
| R2 | Bundle-size impact of the lazy chunk on Angular 6 / webpack 4 not yet measured | Measure in the build; manual check in the Angular 6 app |
| R3 | License key is a Grid + Charts bundle key — confirmed by a teammate, not yet observed | NFR-04 runtime check. The Storybook CI workflow does not set `VITE_AG_GRID_LICENSE_KEY`, so deployed Storybook will show a watermark |
| R4 | Turning text selection off on chart grids changes copy behaviour for users of those grids | Clipboard module provides Ctrl+C and the Copy menu items; documented in CHANGELOG |
| R5 | Two copies of `ag-charts-community` ship (14.1.0 for `<lp-chart>`, 14.0.2 for grid charts) | Deferred cleanup — needs a tracking item |
| P1 | Product to confirm: Bar vs Column on Facilities (Q12), default "all types" (Q11), scope of "analytics" (Q2) | Revisit when product responds; changes are config-level or additive |

---

## 7. Extension Compliance (Requirements stage)

**Security Baseline**

| Rule | Status | Note |
|---|---|---|
| SECURITY-05 | Compliant | NFR-11 — chart config validated against an allowlist |
| SECURITY-10 | Compliant | NFR-09 — exact pin, lock file, `npm audit` in build instructions |
| SECURITY-15 | Compliant | NFR-10 — lazy-load failure handled, fails safe |
| SECURITY-11 | Compliant | Misuse case covered: consumer-supplied config cannot inject arbitrary options through `charts` (NFR-11) |
| SECURITY-01, 02, 03, 04, 06, 07, 08, 09, 12, 13, 14 | N/A | Client-side UI library: no data stores, network intermediaries, endpoints, IAM, authentication, CDN-loaded scripts or deployed services in scope |

**Property-Based Testing (Partial)** — PBT-09 compliant (`fast-check@4.9.0` already pinned in devDependencies). PBT-02,
03, 07 and 08 apply at Functional Design / Code Generation; candidate properties: the resolver is a pure function, the
output chart-type set is always a subset of the allowlist, and `charts` off yields no chart options.
