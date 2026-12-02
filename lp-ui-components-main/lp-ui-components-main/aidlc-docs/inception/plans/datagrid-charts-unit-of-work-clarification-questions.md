# Units Generation — Clarification Questions

You replied "we need to do both together" (2026-10-08). That can be read more than one way, so I need to confirm
before applying it.

## Ambiguity 1: what "both" refers to

### Clarification Question 1
Which two things should be done together?

A) React and Web Component (Angular 6) together — fold the Web Component work into the core unit, so the first unit
   ships charts for React and `<lp-data-grid>` at the same time. This gives 2 units (see below)
B) Option A and Option B together — I'd need you to describe which parts of each you want
C) Several developers working in parallel (Q5 = B)
D) Other (please describe after [Answer]: tag below)

[Answer]: A — RECOMMENDED (accepted by user 2026-10-08: "use your recomendations")

### If you choose A — resulting decomposition (Option A′)

| Unit | Id | FRs | Count | Delivers |
|---|---|---|---|---|
| 1 | `datagrid-charts-core` | FR-01, 02, 03, 04, 05, 06, 07, 10, 13, 14 | 10 ⚠️ | Select cells → right-click → Chart Range with allowed types, LP theme, in React **and** `<lp-data-grid>` (Shadow DOM, Angular 6); plain grids unchanged |
| 2 | `datagrid-charts-extras` | FR-08, 09, 11, 12, 15 | 5 | Chart all rows, chart window panels and download, selection aggregation status bar, full story catalogue |

- Unit 1 sits at the top of the soft range [8, 10]. It is allowed, but a `unit-warn` is logged and needs your
  confirmation. One more FR would hard-block it.
- Unit 1 starts with the technical spike (Shadow DOM + license), since the Web Component is now in it.

### Clarification Question 2 (only if you chose A)
Do you confirm Unit 1 at 10 FRs, at the soft-warning limit?

A) Yes — proceed with 10 FRs in Unit 1
B) No — move FR-13 (theme) to Unit 2, leaving Unit 1 at 9
C) Other (please describe after [Answer]: tag below)

[Answer]: B — RECOMMENDED (accepted by user 2026-10-08: "use your recomendations"). Keeps one FR of headroom below the hard limit; theme is config-only and verified in Unit 2

### Remaining planning questions
Q3 (release cadence), Q4 (spec handoff) and Q5 (ownership) in `datagrid-charts-unit-of-work-plan.md` are still blank.
If you want my recommendations for those (one `0.3.0` release, AI-DLC flow, one developer), say so.
