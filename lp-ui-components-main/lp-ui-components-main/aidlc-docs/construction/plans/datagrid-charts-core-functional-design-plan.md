# Functional Design Plan — `datagrid-charts-core`

**Unit**: `datagrid-charts-core` — FR-01, 02, 03, 04, 05, 06, 07, 10, 14
**Inputs**: `inception/requirements/datagrid-charts-requirements.md`, `inception/application-design/datagrid-charts-unit-of-work.md`,
spike results (audit.md 2026-10-08T14:15:00Z onward)

## Plan

- [x] Answer the 4 questions below
- [x] `business-logic-model.md` — resolver pipeline, lazy-load lifecycle, menu composition, Web Component flow
- [x] `business-rules.md` — numbered rules (BR-xx) for config validation, precedence, loading, failure, plain-grid parity
- [x] `domain-entities.md` — `DataGridChartsConfig`, resolved chart options, loader state, chart-type allowlist
- [x] `frontend-components.md` — `DataGrid` changes, `<lp-data-grid>` changes, stories, `data-testid`s
- [x] Testable Properties section (PBT Partial: PBT-02, 03, 07, 08 apply to the resolver)

## Already settled (no question needed)

| Topic | Decision | Source |
|---|---|---|
| Config shape | `charts?: boolean \| DataGridChartsConfig`; `true` = all chart types | FR-01, Q11 |
| Chart type ids | AG Grid `ChartType` ids, validated against an allowlist; invalid dropped with dev warning; empty result hides chart items + dev error | FR-02, Q10, NFR-11 |
| Modules | Supplied per grid via `AgGridReact` `modules`; global registry unchanged | FR-03, spike |
| Load failure | Grid renders without charts; `console.error`; `onChartsError(error)` | FR-04, NFR-10 |
| Context menu | Copy, Copy with Headers, separator, Chart Range, Export | FR-07 (revised) |
| Precedence | Anything in `gridOptions` wins over resolver output | FR-05 |
| Cell selection | `cellSelection: true`, `suppressCellFocus: false`, `enableCellTextSelection: false` on chart grids only | FR-06 |
| Chart all rows | Kept; built in Unit 2 | spike Q1 = A |

---

## Question 1
AG Grid reads `modules` only when the grid is created, so a chart grid cannot be created until the lazy chunk has
loaded (usually well under a second, cached after the first grid). What should the user see meanwhile?

A) The grid area with the existing loading state (same size, so the page does not jump), then the chart grid appears
B) The plain grid first (no charts), then the grid is recreated with charts when the chunk arrives — data shows
   sooner, but the grid flickers and any scroll/selection made in that window is lost
C) Other (please describe after [Answer]: tag below)

[Answer]: A — RECOMMENDED (accepted by user 2026-10-08: "use your recommendations")

## Question 2
What happens if `charts` changes after the grid is on screen? This is common when the allowed chart types come from
the consumer's backend (Q9): first render has no config, a moment later it arrives.

A) The grid is recreated with the new chart settings (column layout, sort and filters are re-applied from the props
   the consumer passes; anything the user changed and the consumer did not persist is lost)
B) Only the first value counts; later changes are ignored with a development warning — consumers must wait for their
   config before rendering the grid
C) Other (please describe after [Answer]: tag below)

[Answer]: A — RECOMMENDED (accepted by user 2026-10-08: "use your recommendations")

## Question 3
How does Angular turn charts on for `<lp-data-grid>`?

A) Through the existing `config` property only (`config.charts = { chartTypes: [...] }`) — same as every other option
B) Also add a `charts` HTML attribute for the simple on/off case (`<lp-data-grid charts>`)
C) Other (please describe after [Answer]: tag below)

[Answer]: A — RECOMMENDED (accepted by user 2026-10-08: "use your recommendations")

## Question 4
Spike checks Q2 (Web Component chart window styling) and Q3 (license) are still open in
`datagrid-charts-core-spike-questions.md`. Source reading says both should be fine, but neither has been seen.

A) Proceed with Functional Design now; keep both as UNVERIFIED gates that must pass before Code Generation is approved
B) Wait — I will do both checks first
C) Other (please describe after [Answer]: tag below)

[Answer]: A — RECOMMENDED (accepted by user 2026-10-08: "use your recommendations")

