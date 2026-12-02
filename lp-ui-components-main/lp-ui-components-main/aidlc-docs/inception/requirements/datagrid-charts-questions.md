# DataGrid Integrated Charts — Requirements Clarification Questions

Source: Jira GRID-116 "FR-13 Charts" (sub-tasks GRID-121 lp-ui, GRID-122 Hybrent, GRID-123 Oncare).

Please answer each question by filling in the letter after the `[Answer]:` tag. If no option fits, choose the last
option (Other) and describe your preference. Where a recommendation is given it is only a suggestion.

---

## Section A — Scope

## Question 1
Which repositories does this AI-DLC run cover?

A) lp-ui-components only (GRID-121). Hybrent and Oncare (GRID-122/123) run separately later
B) lp-ui-components plus the Hybrent and Oncare Facility pages, as separate units in this run
C) Other (please describe after [Answer]: tag below)

[Answer]: A — RECOMMENDED (accepted by user 2026-10-08, subject to product review)

## Question 2
The analytics framework part of the ticket (FR-13.11 – FR-13.13, "column-based calculations") is loosely defined.
AG Grid 36 offers two built-in candidates: a status-bar aggregation panel (Sum / Average / Count / Min / Max of the
selected cells) and Calculated Columns (`calculatedColumn` menu item). How should it be handled?

A) Out of scope for this feature — charts only; analytics handled in a later feature once product defines it
B) Include the status-bar aggregation panel only (opt-in)
C) Include Calculated Columns only (opt-in)
D) Include both, each opt-in
E) Other (please describe after [Answer]: tag below)

[Answer]: B — RECOMMENDED (accepted by user 2026-10-08, subject to product review)

## Question 3
GRID-116 cites `persona:system-administrator`, which does not exist in `aidlc-docs/inception/personas/` (only
`persona:grid-end-user` and `persona:ui-consumer-developer` exist). How should FRs cite the persona?

A) Create a new Application_Persona `persona:system-administrator` (governed change)
B) Use the existing `persona:grid-end-user` for chart users and `persona:ui-consumer-developer` for configuration
C) Both — create `persona:system-administrator` for per-grid configuration, `persona:grid-end-user` for chart users
D) Other (please describe after [Answer]: tag below)

[Answer]: B — RECOMMENDED (accepted by user 2026-10-08, subject to product review)

---

## Section B — How users create charts

## Question 4
AG Grid's built-in "Chart Range" charts only the cells the user has selected. The ticket says right-click → Charts
builds a chart "from the filtered grid data" (FR-13.6). Which entry points should be offered?

A) Built-in "Chart Range" only — user selects cells, then right-clicks
B) Built-in "Chart Range" plus an extra right-click item that charts all currently filtered rows (no selection needed)
C) Option B plus a toolbar button that opens the same "chart all filtered rows" flow
D) Other (please describe after [Answer]: tag below)

[Answer]: B — pre-filled from chat 2026-10-08: "we should provide both feature user can right click get chart all
row, but main focus is to select the cells then get the available options". Primary flow = cell selection →
right-click → Chart Range → allowed chart types; secondary = right-click → chart all rows. Change if wrong.

## Question 5
What should the right-click (context) menu contain on a grid with charts enabled? (Grids without charts keep the
browser's native right-click menu.)

A) AG Grid's default items (Copy, Copy with Headers, Export, Chart Range …)
B) Chart items only
C) Default items, with consumers able to customise the list through configuration
D) Other (please describe after [Answer]: tag below)

[Answer]: A — RECOMMENDED (accepted by user 2026-10-08, subject to product review). Consumers can still override via gridOptions.getContextMenuItems

## Question 6
FR-13.5 asks users to pick fields that "group, categorize, and aggregate". AG Grid supports this at two levels.
Which is required?

A) Range charts only — user picks category and series columns in the chart's Data panel; categories can be
   aggregated (Sum / Count / Average / Min / Max)
B) Option A plus Row Grouping and Pivot Charts (user groups by a column; enables RowGroupingModule and PivotModule)
C) Other (please describe after [Answer]: tag below)

[Answer]: A — RECOMMENDED (accepted by user 2026-10-08, subject to product review). Pivot charts deferred to Phase 2

## Question 7
FR-13.7 says a text column should offer only Count. In AG Grid range charts, only numeric columns can be chart
series; text columns act as categories. How should "Count of a text column" be met?

A) Accept AG Grid behaviour — text columns are categories; Count is offered through category aggregation
B) Require Count-by-category charts (e.g. number of facilities per region) even when no numeric column exists
C) Other (please describe after [Answer]: tag below)

[Answer]: A — RECOMMENDED (accepted by user 2026-10-08, subject to product review)

## Question 8
FR-13.8 says a chart is exported "with the same export control as the grid". What does export mean for a chart?

A) Download the chart as an image (PNG/JPEG) from the chart window menu
B) Image download plus exporting the chart's underlying data through the grid's existing Excel/CSV export
C) Other (please describe after [Answer]: tag below)

[Answer]: A — RECOMMENDED (accepted by user 2026-10-08, subject to product review)

---

## Section C — Configuration

## Question 9
Where does the per-grid list of allowed chart types come from (FR-13.3, blocked by Q-10)?

A) The consumer app passes it to `DataGrid` as configuration (hard-coded or fetched from its own backend); the
   library only accepts a config object — recommended, keeps the library unaware of admin storage
B) The library fetches it from a backend endpoint itself
C) Other (please describe after [Answer]: tag below)

[Answer]: A — RECOMMENDED (accepted by user 2026-10-08, subject to product review)

## Question 10
How should chart types be named in the configuration?

A) Use AG Grid's own chart type ids directly (`'groupedBar'`, `'stackedBar'`, `'pie'`, `'donut'`, `'heatmap'` …)
B) LP-owned names that the library maps to AG Grid ids (insulates consumers from AG Grid renames)
C) Other (please describe after [Answer]: tag below)

[Answer]: A — RECOMMENDED (accepted by user 2026-10-08, subject to product review)

## Question 11
When a grid enables charts without listing chart types, what should be offered?

A) All chart types (every type in FR-13.2)
B) Nothing — a chart type list is mandatory when charts are enabled
C) A conservative default set (Column, Bar, Line, Pie)
D) Other (please describe after [Answer]: tag below)

[Answer]: A — RECOMMENDED (accepted by user 2026-10-08, subject to product review)

## Question 12
FR-13.14 lists "Bar (grouped, stacked, 100% stacked)" for the Facilities grid. In AG Grid, "Bar" is horizontal and
"Column" is vertical. Which does the Facilities grid need?

A) Horizontal Bar only
B) Vertical Column only
C) Both Bar and Column
D) Other (please describe after [Answer]: tag below)

[Answer]: A — RECOMMENDED (accepted by user 2026-10-08, subject to product review). Literal reading of FR-13.14; consumer config only, confirm with product

## Question 13
Should a user's created chart be saved and restored (e.g. reopened on return to the screen)?

A) No — charts are transient, closed when the user leaves
B) Yes — the library exposes chart models through callbacks/props; the consumer persists them
C) Other (please describe after [Answer]: tag below)

[Answer]: A — RECOMMENDED (accepted by user 2026-10-08, subject to product review)

---

## Section D — Presentation

## Question 14
Where should a created chart be displayed?

A) AG Grid's default floating chart window over the grid
B) Inside the LP `Modal` component
C) Inside the LP `Drawer` component
D) Configurable per grid, defaulting to AG Grid's floating window
E) Other (please describe after [Answer]: tag below)

[Answer]: A — RECOMMENDED (accepted by user 2026-10-08, subject to product review). Fallback to LP Modal only if the Shadow DOM spike fails

## Question 15
How should chart colours and themes behave?

A) LP palette only (from the existing `LP_CHART_THEME`); user cannot switch themes
B) LP palette by default, user can switch to AG Grid's built-in themes in the chart window
C) Other (please describe after [Answer]: tag below)

[Answer]: A — RECOMMENDED (accepted by user 2026-10-08, subject to product review)

## Question 16
You said charts will be used in both Angular and React applications. How does each app load the library?

A) React apps import the React component from npm; Angular apps use `<lp-data-grid>` from the npm package
   (ES module import via the Angular CLI bundler)
B) React apps import from npm; Angular apps load the `<script src="lp-ui-common.global.js">` IIFE bundle
C) Both patterns exist across Hybrent / Oncare
D) Not sure
E) Other (please describe after [Answer]: tag below)

[Answer]: A — pre-filled from chat 2026-10-08: "i will be using in angular as webcomponent, after npm i lp-ui then
import it and use."

## Question 16a
Which Angular version do the Angular consumers run? (AngularJS 1.x and Angular 2+ differ in how custom elements and
ES-module chunks are handled.)

A) AngularJS 1.x
B) Angular 2–13
C) Angular 14+
D) Not sure
E) Other (please describe after [Answer]: tag below)

[Answer]: B — pre-filled from chat 2026-10-08: "since that is very older version i think angular 6". To be confirmed.

## Question 16b
Angular 6 builds with webpack 4, which ignores the `exports` map in our `package.json` and cannot parse some modern
JavaScript syntax (for example `?.` and `??`) unless the app transpiles `node_modules`. Does the Angular 6 app already
use `<lp-data-grid>` (or any other lp-ui Web Component) successfully today?

A) Yes — `<lp-data-grid>` already works in the Angular 6 app (tell me the import line after the tag)
B) Yes — other lp-ui Web Components work, but not `<lp-data-grid>` yet
C) No — this feature would be the first lp-ui usage in the Angular 6 app
D) Not sure
E) Other (please describe after [Answer]: tag below)

[Answer]: A — from chat 2026-10-08: "yes it already working" (the file previously held "6", read as the Angular
version, already captured in Q16a).

---

## Section E — Technical constraints

## Question 17
What row model do the Hybrent and Oncare Facility grids use? Integrated Charts only charts rows loaded in the
browser, so with server-side loading only the loaded page/block would be charted.

A) Client-side (all rows loaded) — charts cover all filtered rows
B) Server-side or paginated — charting only the loaded rows is acceptable
C) Server-side or paginated — charts must cover all filtered rows (needs a separate data fetch for charting)
D) Not sure
E) Other (please describe after [Answer]: tag below)

[Answer]: B

## Question 18
`ag-charts-enterprise` is large. How should it be bundled?

A) Lazy-load — fetched only when a grid enables charts; plain grids never download it (recommended)
B) Always bundled into the DataGrid entry
C) Separate opt-in entry point the consumer imports once (e.g. `@procurementpartners/lp-ui-components/DataGridCharts`)
D) Other (please describe after [Answer]: tag below)

[Answer]: A — pre-filled from chat 2026-10-08: "we should load it lazily to performance perspective but ... this we
would be using in angular and react both applications." See Question 18a for the script-tag bundle caveat.

## Question 18a
Lazy loading only works for npm (ES module) consumers. The `<script>` IIFE bundle (`lp-ui-common.global.js`) is a
single file and cannot fetch a separate chunk, so charts code would be inside it whether used or not. If any Angular
app uses the script-tag bundle (Question 16 = B or C), which should we do?

A) Accept it — the single global bundle always contains charts
B) Ship two global bundles: `lp-ui-common.global.js` (no charts) and `lp-ui-common.charts.global.js` (with charts);
   the app picks one script tag
C) Not applicable — no app uses the script-tag bundle
D) Other (please describe after [Answer]: tag below)

[Answer]: C — pre-filled from chat 2026-10-08 (Angular imports from npm, not the script tag). Change if any app uses
`lp-ui-common.global.js`.

## Question 19
Canvas charts cannot render in jsdom (Vitest). What verification is acceptable?

A) Unit tests for configuration mapping (props → AG Grid options, chart-type whitelist) plus Storybook stories with
   manual browser verification of the rendered charts
B) Option A plus automated browser tests (BrowserStack) for chart rendering
C) Other (please describe after [Answer]: tag below)

[Answer]: A — RECOMMENDED (accepted by user 2026-10-08, subject to product review)

---

## Section F — Extensions

## Question: Property-Based Testing Extension
Should property-based testing (PBT) rules be enforced for this project?

A) Yes — enforce all PBT rules as blocking constraints (recommended for projects with business logic, data transformations, serialization, or stateful components)
B) Partial — enforce PBT rules only for pure functions and serialization round-trips (suitable for projects with limited algorithmic complexity)
C) No — skip all PBT rules (suitable for simple CRUD applications, UI-only projects, or thin integration layers with no significant business logic)
X) Other (please describe after [Answer]: tag below)

[Answer]: B — RECOMMENDED (accepted by user 2026-10-08, subject to product review). Scoped to the pure chart-options resolver

## Question: Security Extensions
Should security extension rules be enforced for this project?

A) Yes — enforce all SECURITY rules as blocking constraints (recommended for production-grade applications)
B) No — skip all SECURITY rules (suitable for PoCs, prototypes, and experimental projects)
X) Other (please describe after [Answer]: tag below)

[Answer]: A — RECOMMENDED (accepted by user 2026-10-08, subject to product review)
