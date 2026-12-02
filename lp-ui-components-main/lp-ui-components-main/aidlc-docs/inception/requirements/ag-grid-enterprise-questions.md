# AG Grid Enterprise Migration — Requirement Verification Questions

Please answer the following questions to help define the scope of the enterprise migration.

## Question 1
What enterprise features do you need from AG Grid Enterprise? (Select all that apply or describe in Other)

A) Server-Side Row Model (SSRM) — for large datasets with server-side filtering/sorting/grouping
B) Row Grouping + Aggregation — group rows by column values, show subtotals
C) Enterprise Set Filter — native multi-select filter replacing our custom SetFilter
D) Excel Export — export to .xlsx format (we already have CSV via community)
E) All enterprise features — license the full suite and adopt features incrementally
F) Other (please describe after [Answer]: tag below)

[Answer]: F, for now we need to have manage columns

## Question 2
Do you already have an AG Grid Enterprise license key, or does one need to be procured?

A) Yes, we have a license key ready to configure
B) No, license needs to be procured (proceed with code migration, key added later)
C) Using a trial key for now
D) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 3
Should the custom SetFilter implementation (currently a community workaround) be replaced with AG Grid's native enterprise Set Filter?

A) Yes — replace our custom SetFilter with AG Grid's native enterprise Set Filter module
B) No — keep our custom SetFilter (it works fine and we prefer our UX)
C) Both — support native enterprise Set Filter as default but keep custom as a fallback option
D) Other (please describe after [Answer]: tag below)

[Answer]: B

## Question 4
What is the licensing model for consumers of this library? Should enterprise modules be a peer dependency or bundled?

A) Peer dependency — consumers must provide their own `ag-grid-enterprise` license (library re-exports enterprise modules)
B) Bundled — enterprise is a direct dependency of this library (license key provided at runtime)
C) Optional — enterprise features are tree-shakeable; consumers who don't have enterprise get graceful fallback to community behaviour
D) Other (please describe after [Answer]: tag below)

[Answer]: B

## Question 5
Should Row Grouping features be exposed through the DataGrid component API?

A) Yes — add grouping props (`rowGroupPanelShow`, `groupDefaultExpanded`, `autoGroupColumnDef`, etc.)
B) Not now — just migrate the package, expose grouping later as a separate feature
C) Other (please describe after [Answer]: tag below)

[Answer]: B

## Question 6
Are there any other AG Grid Enterprise features you specifically want exposed in the DataGrid API immediately?

A) Master/Detail (expandable row detail panels)
B) Clipboard with range selection (Excel-like copy/paste)
C) Status Bar (row count, aggregation summary footer)
D) Column Menu enhancements (enterprise column menu with tabs)
E) None — just do the package migration, features will be added incrementally
F) Other (please describe after [Answer]: tag below)

[Answer]: F, if we have server side filter, inside table, datagrid should not filter the data.

## Question 7
Should this migration maintain backward compatibility with the existing `DataGridProps` API?

A) Yes — no breaking changes; enterprise features are additive optional props only
B) Minor breaks acceptable — if enterprise changes improve the API, breaking changes are OK with a major version bump
C) Other (please describe after [Answer]: tag below)

[Answer]: B, but before that take confirmation

