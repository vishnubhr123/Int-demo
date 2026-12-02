# Functional Design Plan — `datagrid-charts-extras`

**Unit**: `datagrid-charts-extras` — FR-08, FR-09, FR-11, FR-12, FR-13, FR-15
**Builds on**: `datagrid-charts-core` (resolver, loader, `DataGridChartsConfig`)

## Plan

- [x] Answer the 3 questions below
- [x] `business-rules.md`, `domain-entities.md`, `business-logic-model.md` (with Testable Properties), `frontend-components.md`

## Already settled (no question needed)

| Topic | Decision | Source |
|---|---|---|
| Chart all rows | Kept; right-click item below Chart Range; charts every displayed row (after filters/sort) of the visible data columns via `api.createRangeChart` with no row bounds; disabled when no rows are displayed; only allowed chart types | FR-08, spike Q1 = A |
| Rows covered | Server-side / paginated grids: rows loaded in the browser | Q17 = B |
| Chart window panels | AG Grid's Settings / Data / Format panels stay on (not suppressed); category aggregation Sum / Count / Average / Min / Max is AG Grid built-in | FR-09, Q6, Q7 |
| Export | Chart window toolbar Download (PNG / JPEG), AG Grid built-in — verified, not re-implemented | FR-12, Q8 |
| Theme | One custom chart theme `lp` built from `LP_CHART_PALETTE_FILLS/STROKES` and LP fonts; `chartThemes: ['lp']` so no theme switching | FR-13, Q15 |
| Release | `0.3.0` MINOR; CHANGELOG entry | NFR-08, Q3 |

---

## Question 1
How should the "Chart all rows" submenu be laid out?

A) The same group → type structure as Chart Range (Column ▸ Grouped / Stacked / 100% Stacked, Bar ▸ …), showing only
   the grid's allowed chart types — users see one familiar structure in both places
B) A flat list of the allowed chart types
C) Other (please describe after [Answer]: tag below)

[Answer]: A — RECOMMENDED (accepted by user 2026-10-08: "use your recommendations")

## Question 2
Where does the selection-aggregation status bar (Sum / Average / Count / Min / Max of selected cells, FR-11) live?

A) Inside the charts config: `charts: { selectionAggregation: true }` — only available on chart grids
B) As its own prop, `selectionAggregation`, usable with or without charts — it is the first piece of the separate
   "analytics" requirement (FR-13.11), so it should not depend on charts. Turning it on also turns on cell selection
C) Other (please describe after [Answer]: tag below)

[Answer]: B — RECOMMENDED (accepted by user 2026-10-08: "use your recommendations")

## Question 3
Can a grid turn "Chart all rows" off?

A) No — it is always present on chart grids
B) Yes — `charts.chartAllRows`, default `true`, so a grid can match the product design's menu exactly
C) Other (please describe after [Answer]: tag below)

[Answer]: B — RECOMMENDED (accepted by user 2026-10-08: "use your recommendations")

**Recommendations**: Q1 = A, Q2 = B, Q3 = B.
