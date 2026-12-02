# Changelog

All notable changes to this project will be documented in this file.

This project follows [Semantic Versioning](https://semver.org/):
- **MAJOR** – Breaking API changes (removed/renamed props, changed behavior)
- **MINOR** – New features, new components, new props (backward-compatible)
- **PATCH** – Bug fixes, documentation, performance improvements

## [Unreleased]
- **PdfViewerWithBoundingBoxes: one tooltip card at a time:** the selected box keeps its card open, so hovering or Tabbing to a second box showed two overlapping cards. While the pointer or keyboard focus is on a box other than the selected one, the selected box's card is now hidden; it returns when that box is left. Selection is unchanged (it stays with the host), so a card opened by a click is not closed by an outside click, and hovering or focusing the selected box itself keeps its card. The viewer root carries `data-other-box-active` while another box is active, set from delegated hover and focus handlers without a re-render. No new props, no `:has()`.

- **DataGrid date filter: Day calendar keeps the chosen Month and Year:** in the split Month / Day / Year field, opening the Day calendar before a full date was entered started on the committed value or today, so choosing Month and Year and then a day from the calendar replaced them with today's month and year. The calendar now starts on the Month and Year already chosen and falls back to today only for segments that are empty.
- **LineItemEditor: display-only confidence marks (IMA-982):** new optional `confidenceMarks` prop, `{ [rowId]: { [fieldId]: tooltipText } }`, outlines a cell in the warning tone (the same outline as the header field indicator) and shows the text as its tooltip (also announced through `aria-describedby`). A mark is not a flag: it never adds the row Confirm action and stays after the row is confirmed. Confirm is unchanged and still comes only from `mathMismatch` and the built-in `cellConfidence` flags, so `confirmRow` / `confirmedRows` behave as before for mismatch rows. Removed rows show no marks. Works on editable cells and on read-only cells (such as the derived Extended column). React only (`<lp-line-item-editor>` does not expose it). New `LineItemGridRow.confidenceMarks`. `@since 0.2.46`.
- **PdfViewerWithBoundingBoxes: `warning` box tone (IMA-982):** `PdfBoundingBoxTone` adds `'warning'`, the orange `--lp-color-warning` (`#b54708`), so a PDF box can match a field outlined with the warning tone. It has the same frame and fill as `low` (one `--lp-pdfv-box-tone` variable drives both) and renders the same colour as the existing `medium` tone. `@since 0.2.46`.
- **LineItemEditor: bulk-remove action and host zero-line rule (IMA-1083):** `bulkRemove.removeRows(rowIds, action)` now gets a second argument, `BulkRemoveAction` (`'row'` for the row-menu Delete line, `'all'` for Delete all lines, `'zero'` for Delete zero lines), so a host can tell a single delete from a bulk action. Previously the row-menu Delete line also called `removeRows([rowId])`, so a host that filtered the ids to apply its own Delete zero lines rule filtered single deletes too, and a row-menu delete of an ordinary line could do nothing; with `action` the host can apply its filter to `'zero'` only. New optional paired props `isZeroLine(row: GenericGridRow) => boolean` and `zeroLineHint: string` (set both or neither; enforced by the `ZeroLineRule` type): `isZeroLine` decides the Delete zero lines targets, count and enabled state in both the invoice preset and custom `fields` mode. It receives the grid row (reviewer edits applied, added rows included, `catchweightQuantity` in invoice mode) and is never called for removed rows. If `isZeroLine` is set without a hint at runtime, no hint is shown rather than the default text. Without the new props, behaviour and hint text are unchanged. React only: `<lp-line-item-editor>` does not expose bulk delete. New exports: `BulkRemoveAction`, `ZeroLineRule`, `LineItemEditorBaseProps`; `LineItemEditorProps` is now a type alias. `@since 0.2.45`.
- **DataGrid charts: blank and date labels (GRID-209):** AG Grid charts read raw cell values, not the column's `valueFormatter`. Pie and donut charts now keep rows with a blank label (AG Charts dropped them, so a slice went missing) and show them as `-`, like Hybrent; bar / column / line category labels and tooltips also show blanks as `-`. ISO dates (`YYYY-MM-DD`, with or without a time) and `Date` values in chart labels, legends and tooltips are shown in the grid's date format instead of `2026-11-19`. New optional `charts.dateFormat` (numeric tokens `YYYY`, `YY`, `MM`, `M`, `DD`, `D`; month names such as `MMM` are not supported; default `MM/DD/YYYY`), also available through `<lp-data-grid>` `config.charts`. Grid charts only; the standalone `<lp-chart>` theme is unchanged. Grouped-category axes (charts built from grouped rows) keep AG Grid's default labels. Relies on AG Charts' undocumented `allowNullKeys` series option, covered by a real-AG-Charts test that fails if an upgrade drops it. `@since 0.3.1`.
- **DataGrid date filter fixes:** the filter popup keeps at least 30px from the right edge of the viewport; the calendar now matches the Month / Day / Year row width so all 7 weekday columns show; picking a day closes only the calendar (the filter popup stays open); Apply closes the date filter popup (`closeOnApply`). The Month and Year fields use a scrollable, theme-coloured option list under the field (replacing the browser's native `datalist`) that opens on click, typing or ArrowDown and supports ArrowUp/Down + Enter. Emptying a Month / Day / Year field in one go (select-all + Backspace) now keeps it empty and clears the date instead of restoring the previous value. New optional `CompactDateInput` prop `onValueClear`. `@since 0.2.39`.
- **DataGrid filter Apply gating:** for native text / number / date / set filters that show an Apply button, Apply stays disabled until it would change something: the draft model must differ from the applied one, and a date filter needs a complete date (Single Day: the date; Date Range: both dates). The native Clear button is likewise disabled while the popup has nothing to clear (nothing typed, checked or entered), including right after Clear is clicked and when every value of an applied set filter is unchecked; Apply then stays available to commit the emptied selection and remove the filter. For a date filter, all Month / Day / Year fields empty counts as nothing to clear (Apply removes an applied date), while a partly entered date keeps Clear enabled and Apply disabled. Clear on a date filter now keeps the selected operator (e.g. Date Range stays selected, with empty dates) instead of resetting to Single Day. When a date filter is applied, Clear also removes it right away (the grid re-filters, e.g. one server request for all rows) without pressing Apply; with nothing applied, Clear only resets the popup and sends no request. Disabled Apply / Clear buttons are visibly greyed out (`--lp-color-disabled-bg` / `--lp-color-input-disabled-text`, `not-allowed` cursor, no hover). Prevents no-op server requests. Filters without an Apply / Clear button, and custom filters, are unaffected. New internal export `gateFilterApplyButton` (column menu module). `@since 0.2.39`.
- **DataGrid: floating Filters dialog (`filterPanel.presentation: 'floating'`):** design-system parity with the ap-prototype filter launcher. A funnel launcher (outlined, filled while filters are active, plus "Clear all filters") is portaled into `filterPanel.launcherHost` (for example the `Tabs` `activeCompanion`), with `launcherLabel` naming it ("Manage filters for ..."). It opens a draggable, non-modal "Filters" dialog under the launcher (close X or Escape) hosting AG Grid's New Filters Tool Panel with every filterable column preloaded, a "Search for filter..." box with an "N of M" count, an applied-filter dot, applied rows listed first and a per-row clear. Ported from `@propar-dave/ui-core` 6.1.1 `GridFloatingToolPanel`, without its header Apply: filters still apply immediately. The side-bar Filters button is hidden in this mode. Default `'sidebar'` (no change). `@since 0.2.36`.
- **DataGrid: `filterPanel.hideButton`:** new optional flag hides the Filters button in the side-bar strip while the panel stays registered, so a host can open it from its own control (`api.openToolPanel('filters')`), for example the filter launcher beside the active tab. With `columnPanel` also enabled only the Filters button is hidden and Columns stays; when Filters is the only panel the whole strip is hidden. Default `false` (no change). `@since 0.2.36`.
- **Tabs: `activeCompanion`:** new optional `activeCompanion?: ReactNode` prop renders an independent control (for example a filter launcher icon button) beside the ACTIVE tab only, matching the design-system `page-tab-active-companion`. It is not a tab: it renders outside the tablist (so the tablist owns only tabs, as ARIA requires), placed over space reserved after the active tab and measured with ResizeObserver, outside the arrow-key order, and never changes the active tab. The active underline runs under it so the tab and companion read as one unit. Backward compatible: omit it and nothing changes. React only; `<lp-tabs>` does not expose it. `@since 0.2.36`.
- **ItemsTabPanel: hide built-in header / subtotal:** new `showHeader` and `showSubtotal` props (both default `true`, backward-compatible) let a host that renders its own "Items / Subtotal" header drop the panel's own heading and subtotal figure, with no CSS override of the shared library. `showHeader={false}` hides the whole header (heading + subtotal); `showSubtotal={false}` hides only the subtotal figure. `LineItemEditorEditable` forwards both, and `<lp-line-item-editor>` exposes them as `hide-header="true"` and `hide-subtotal="true"`. `@since 0.4.0`.
- **LineItemEditor is now schema-driven (dynamic fields):** `ItemsTabPanel` (the component developers already use) accepts an optional `fields` schema and `semantics` config so different platforms (Hybrent, Oncare, …) can render their own line-item shapes — different fields, labels, and values — with no new component. Omit `fields` and it renders the invoice exactly as before (default); pass a `FieldDescriptor[]` (`id`, `label`, `kind`, plus optional `required`, `width`/`floor`, `shortLabel`, `stackLabel`, `align`, `editable`, `flex`, `select`/`selectOptions`, and `role`/`validate`/`format`/`confidence` hooks) with rows keyed by field id, and the grid drives headers, numeric alignment, select vs text editing, required-empty detection, the responsive/stacked layout, and the add-row form from the schema. Opt-in `SemanticsConfig`: a subtotal that sums the `role: 'subtotalSource'` field, a `derivedCheck { factors, equals, tolerance }` arithmetic flag (factors may be fallback lists, e.g. `['catchweightQuantity','quantity']`), configurable `stackGroups`, and `mergeFields`. New exports: `FieldDescriptor`, `ResolvedColumn`, `GenericGridRow`, `SemanticsConfig`, `DerivedCheck`, `CellConfidence`, `SchemaAddRow`, `normalizeSchema`, `solveSchemaLayout`, `computeSubtotal`, `hasDerivedMismatch`, `resolveStackGroups`, `invoiceSchema`, `invoiceSemantics`.
  - **Invoice behavior unchanged (backward compatible):** `LineItemEditor` / `ItemsTabPanel` / `useLineItemReviewState` keep their public API and UI. The invoice columns/semantics are now a built-in `invoiceSchema` + `invoiceSemantics` preset the component uses by default, so there is one implementation; the previously hardcoded `GRID_COLUMNS`, required-field list, numeric classification, chip labels, subtotal, and math-mismatch check all derive from that preset. All existing tests pass unmodified.
- **DataGrid horizontal scrubber (design-system parity):** when columns overflow, a compact floating handle sits 2px above AG Grid's native horizontal scrollbar, matching the design-system grid: a 76×20px white pill (1px input border, 8px radius, soft shadow) inside a 76×40px drag target, with three grip bars and inert left/right chevrons that dim at the start/end. It is centered over the proportional native-thumb position and moves as the grid scrolls. Drag anywhere on the pill to scroll relative to where you pressed (a press without movement never scrolls); ←/→ step 40px, Page Up/Down step 80% of the view, Home/End jump to the edges. It is a focusable `role="scrollbar"` ("Scroll grid horizontally", `aria-valuemin/max/now`, `aria-valuetext`, `aria-controls`) with `grab`/`grabbing` cursors; the native scrollbar is unchanged. While it shows, the grid reserves a 56px end-of-list safe area so the last row scrolls clear of it. It clears pinned-bottom rows, the pagination footer and the selection status bar. Column menus, filter popups and the rows-per-page list stay above it, narrow grids included, and it hides while the Row Size panel is open. Works in React and `<lp-data-grid>`. On by default: new `horizontalScrubber` prop (`false` turns it off; `{ ariaLabel, ariaValueText }` translates it, `DataGridHorizontalScrubberConfig`), `<lp-data-grid horizontal-scrubber="false">`, the `horizontalScrubber` element property, or `config.horizontalScrubber`. Overridable: `--lp-datagrid-scrubber-pinned-bottom-offset`, `--lp-datagrid-scrubber-row-clearance` (56px), `--lp-datagrid-scrubber-radius` (8px), `--lp-datagrid-scrubber-shadow`, `--lp-datagrid-scrubber-gap` (2px). New export: `DataGridHorizontalScrubberConfig`.
  - The grid container now contains horizontal overflow (`min-width: 0; max-width: 100%; overflow-x: clip`) and is a positioned, isolated stacking context (`position: relative; isolation: isolate`), so wide columns never scroll the page sideways and the handle never paints over page chrome. A `width` wider than the parent is now capped at the parent's width. These rules have zero specificity, so a `className` rule overrides them.
  - Not shown when `gridOptions.enableRtl` is on; the native scrollbar remains.
- **DataGrid error state (design-system `grid-region-state` parity):** a host-driven error panel shown in the grid body when data cannot be loaded, completing the grid region states alongside no-data and no-results. It is a design-system empty-state-style panel on the standard white surface with a red `triangle-exclamation` icon, a red "Unable to load data" title and a red border (`--lp-color-danger`, fallback `#b42318`) — the panel background is **not** filled red (DS `ai_rules.do`). It uses `role="alert"`, renders a text-link-style **Try Again** retry (a `Button variant="text"` that keeps button semantics), and never moves focus on show. The error state is **not dismissible**: it clears only when the consumer clears the prop after the load succeeds. The header, floating filters and footer stay mounted above it, and it takes **precedence** over the no-data / no-results panels — it renders whatever the row count and suppresses the empty-state overlay while shown. New `error?: boolean | DataGridErrorStateConfig` prop: `true` shows the panel with the defaults; a `DataGridErrorStateConfig` object overrides `icon` (default `triangle-exclamation`, `null` hides), `title` (default `'Unable to load data'`, a load-failure title, never passive no-data copy), `body` (default `'Something went wrong while loading. Try again.'`, `null` hides) and `retry` (default `{ label: 'Try Again' }`, `null` hides; `retry.onClick` takes no arguments because a load retry is owned by the host, not the grid). Omitted / `false` hides the panel. Additive and backward-compatible: the `emptyState`, `onEmptyStateAction` and `noRowsMessage` API and the no-data / no-results panels are unchanged. Works in React (`<DataGrid error />` / `<DataGrid error={{ … }} />`) and in `<lp-data-grid>` via `config.error` — config-only, with no HTML attribute, because `retry.onClick` is a function that cannot be expressed as an attribute (the same reason `config.emptyState` is config-only). It still renders when `gridOptions` supplies its own overlay, since it is a DataGrid-level concern rather than an AG Grid overlay (AG Grid has no error overlay type). New exports: `DataGridErrorStateConfig`, `DataGridErrorRetryAction` (both `@since 0.3.1`).

## [0.2.48] - 2026-12-02

- fix(PdfViewer): resync the active-box mark before paint and when boxes change
- fix(PdfViewer): hide the selected card for hover or focus on another box without :has()
- fix(PdfViewer): show one box tooltip card at a time


## [0.2.47] - 2026-12-01

- fix(DataGrid): Day calendar keeps the chosen Month and Year in the date filter


## [0.2.46] - 2026-11-30

- fix(LineItemEditor): address Sonar findings in confidence marks story and test
- feat(LineItemEditor, PdfViewer): confidence marks without Confirm and warning box tone (IMA-982)


## [0.2.45] - 2026-11-26

- test(LineItemEditor): isZeroLine sees reviewer-added rows; changelog note on row delete
- fix(LineItemEditor): use <output> for the story's removed-lines status (Sonar)
- feat(LineItemEditor): bulkRemove action and host zero-line rule (IMA-1083)


## [0.2.44] - 2026-11-25

- chore: renumber to 0.2.43 after 0.2.41 and 0.2.42 were released from main
- fix(DataGrid): date filter parity in the floating Filters dialog; bump to 0.2.41
- fix(DataGrid): theme the floating Filters panel like the grid
- fix(DataGrid): floating Filters controls match the column filter popup
- fix(DataGrid): Sonar findings in the floating Filters panel
- chore: bump to 0.2.39 and add changelog section
- fix(Tabs): seamless companion underline on every tab
- fix(Tabs): close the underline seam between the active tab and its companion
- fix(Tabs): render activeCompanion outside the tablist
- fix(DataGrid): match AG Grid 36 styled-root wrappers when raising popups over the Filters dialog
- fix(DataGrid): keep grid popups above the floating Filters dialog
- fix(DataGrid): review fixes for the floating Filters panel
- feat(DataGrid): floating Filters dialog with tab launcher (filterPanel.presentation)
- feat(DataGrid): filterPanel.hideButton to hide the Filters side-bar button
- feat(Tabs): add activeCompanion for a control beside the active tab


## [0.2.43] - 2026-11-25
- **DataGrid date filter: split Day segment and select chevron (visible change, all grids).** The Day field's calendar control is now a split 40px segment with a divider, as in the design system, instead of an inline chevron. Operator selects in the column filter popup and the floating Filters dialog ("Contains", "Single Day") show the design-system chevron instead of AG Grid's small-down glyph. In the floating Filters dialog the date operator and fields sit on one white card, a filter's Clear-only footer is hidden (the row clear replaces it), and the Month / Year lists and the calendar open over the dialog instead of being clipped inside it.
- **DataGrid: floating Filters dialog (`filterPanel.presentation: 'floating'`):** design-system parity with the ap-prototype filter launcher. A funnel launcher (outlined, filled while filters are active, plus "Clear all filters") is portaled into `filterPanel.launcherHost` (for example the `Tabs` `activeCompanion`), with `launcherLabel` naming it ("Manage filters for ..."). It opens a draggable, non-modal "Filters" dialog under the launcher (close X or Escape) hosting AG Grid's New Filters Tool Panel with every filterable column preloaded, a "Search for filter..." box with an "N of M" count, an applied-filter dot, applied rows listed first and a per-row clear. Ported from `@propar-dave/ui-core` 6.1.1 `GridFloatingToolPanel`, without its header Apply: filters still apply immediately. The side-bar Filters button is hidden in this mode. Default `'sidebar'` (no change). `@since 0.2.43`.
- **DataGrid: `filterPanel.hideButton`:** new optional flag hides the Filters button in the side-bar strip while the panel stays registered, so a host can open it from its own control (`api.openToolPanel('filters')`), for example the filter launcher beside the active tab. With `columnPanel` also enabled only the Filters button is hidden and Columns stays; when Filters is the only panel the whole strip is hidden. Default `false` (no change). `@since 0.2.43`.
- **Tabs: `activeCompanion`:** new optional `activeCompanion?: ReactNode` prop renders an independent control (for example a filter launcher icon button) beside the ACTIVE tab only, matching the design-system `page-tab-active-companion`. It is not a tab: it renders outside the tablist (so the tablist owns only tabs, as ARIA requires), placed over space reserved after the active tab and measured with ResizeObserver, outside the arrow-key order, and never changes the active tab. The active underline runs under it so the tab and companion read as one unit. Backward compatible: omit it and nothing changes. React only; `<lp-tabs>` does not expose it. `@since 0.2.43`.
## [0.2.42] - 2026-11-25

- refactor(PdfViewer): build box aria-label without nested template literals (Sonar)
- feat(PdfViewer): hide confidence on neutral boxes; bump to 0.2.41
- GRID-209 review follow-up: document dateFormat tokens and grouped-category scope
- GRID-209 date discrepancy and pie chart issue for blank values


## [0.2.41] - 2026-11-24
- **PdfViewerWithBoundingBoxes: hidden confidence for neutral boxes (FR-08 CR-02, IMA-1034 / IMA-1035):** a box with an empty `confidence` string (the neutral tone, when the host hides confidence) no longer renders an empty confidence line in its tooltip, and its aria-label no longer ends with "confidence " (it reads "Page 1, Total, extracted text 10.00"). Boxes with a confidence string are unchanged. The neutral tone itself (`tone: 'neutral'`, brand blue `--lp-color-primary` / `#005390` frame, 12% tint fill, approved on IMA-980) shipped in 0.2.40; a selected neutral box stays blue with the stronger 32% fill, like the other tones. A keyboard-focused neutral box now shows a focus ring (`--lp-color-input-focus-ring`), because its border is already the brand blue that focus switches to; the confidence tones keep their existing focus style. A box with no `confidence` value at all is treated like an empty one instead of throwing. No other tone changed. `@since 0.2.41`.
## [0.2.40] - 2026-11-23
- **PdfViewerWithBoundingBoxes: neutral box tone (`tone: 'neutral'`):** a fourth `PdfBoundingBoxTone` for hosts that hide confidence. The box uses the brand blue (`--lp-color-primary`, fallback `#005390`) for its frame and a light tint of the same colour for its fill (12%, 32% when selected, like the other tones). It is the one colour that cannot be read as good or bad, since the confidence colours are green, orange and red. Additive and opt-in: the confidence tones are unchanged. `@since 0.2.40`.
- **LineItemEditor: Enter applies a line cell value:** pressing Enter in a text or number line cell now applies the typed value straight away (as leaving the cell does) and keeps focus in that cell; it does not move to another cell. IME composition and key repeat are ignored. Before, Enter did nothing and the value was only applied on blur, so no existing behaviour is lost. Tab now moves through the line's fields in the browser's order: AG Grid's own Tab handling (which jumped grid cells and cancelled the key) is turned off for line cells (`suppressKeyboardEvent`) and line strips. When leaving a cell applies a value and the line re-renders, focus stays on the field Tab (or a click) moved to, instead of falling to the page. `@since 0.2.40`.
- **LineItemEditor: host-supplied arithmetic mismatch:** new optional `rowExtensions.mathMismatch(row)`. When supplied, it replaces the built-in check (`(catchweightQuantity ?? quantity) x unitPrice` vs `extendedPrice`) for the attention marker and the confirm control; removed and confirmed lines never count. Use it when the shown amount is not what the check should compare against (for example a host that shows a calculated amount and compares it with the amount read from the document). Opt-in and backward-compatible: without it the built-in check runs as before. `@since 0.2.40`.
- **LineItemEditor: row indicators moved after the line number (visible change for consumers of `rowExtensions.indicators`):** indicators now sit between the line number and the status icon / row menu (stacked under the number in the card layout, beside it in the one-row table layout), matching the design-system line cell. Before, they hung outside the number on its left, where they could touch the gutter edge. The line number no longer shifts, and a row without an indicator renders nothing there. No API change.
- **PopoverDropdownMenu checkbox item:** new optional `checked?: boolean` on `PopoverDropdownMenuItem`. When set (true or false) the item renders a 16px checkbox before its label (success-colored with a white check when ticked, design-system look), uses `role="menuitemcheckbox"` with `aria-checked`, and choosing it calls `onSelect` without closing the menu so the new state is visible. The consumer owns the value. `icon` and `href` are ignored on a checkbox item. Additive and backward-compatible: items without `checked` render and close exactly as before. First consumer: SimpleAP OCR Review "Model Training" toggle (ap-prototype placement). `@since 0.2.40`.
- **PdfViewerWithBoundingBoxes: Veryfi-style box frame; selected box has its own colour:** boxes now look like Veryfi's: the frame is drawn outside the OCR region (a `::before` overlay) with clear space around the text (3px above and below, 4px to each side), so the border no longer sits on the letters. The border is a thin 1.5px line in the box's tone (was 2px), the radius is 4px (was 6px), and the fill stays a light 12% tint. The selected box keeps its confidence colour with a stronger fill (32%), as in the design system and the deployed ap-prototype. The box card is a light card with a border in every state (design system `.pdf-box-tooltip`), and the selected box card title takes the box colour. The hit area is still the exact region. The selected box also keeps a light card under it with the field name and confidence (ap-prototype), so the selection is visible even on a coloured part of the page; empty tooltip lines are hidden.
- **DocumentReviewSplitView: app content no longer paints over the divider:** the work surface is now an isolated stacking context (`isolation: isolate`), so a host element with a high `z-index` (for example a sticky total bar) can no longer cover the divider line or its grab area.
- **DocumentReviewSplitView: reset the split:** double-clicking the resize divider (or pressing Enter on it) restores `defaultPaneWidth`, matching ap-prototype; the divider tooltip reads "Drag to resize · double-click to reset · ←/→ to adjust". `onPaneResize` fires with the restored width. No effect when `resizable` is false.
- **LineItemEditor: `isFieldActive` outlines one field:** new `rowExtensions.isFieldActive(row, fieldId)`; the field gets `data-active="true"` and a 1.6px solid brand outline on the value (for the cell linked to a selected document box). Additive.
- **Text size matches ap-prototype (14px):** `MixedReadWriteDataRow` values and in-place inputs use the DS nav size (14px; the 13px override is removed), and `LineItemEditor` cell values and inputs are 14px (was 13px). Line-item input frames are 32px tall (`h-8` in the prototype), inset 5px in the 42px row. Affects every screen using these components.
- **QuietEditableGridCell: no focus glow:** a focused cell now shows only its 1px brand frame (the invalid state keeps its error frame), matching ap-prototype. A focused cell with a warning or danger stroke, or an invalid cell, keeps its tone frame and adds a second 1px ring of the same tone, so focus stays visible there. The 3px focus ring (and the 3px error ring on an invalid cell) is removed. Affects every grid that uses this cell.
- **MixedReadWriteDataRow: `selected` prop:** marks the row as linked to the host's selection; the value area gets a 1.6px solid brand outline, no glow (`mixed-rw-selected`, `data-selected`), as on the ap-prototype selected field, and it wins over a confidence stroke while set. Additive.
- **PdfViewerWithBoundingBoxes: no glow:** the selected box has no halo (was a 4px focus ring); its tone border and stronger fill carry the selection. Keyboard focus on a box shows the brand border instead of a ring.
- **LineItemEditor: `onRowFocus` reports the focused field:** `rowExtensions.onRowFocus(row, fieldId?)` now receives the id of the field whose control took focus (`quantity`, `unitPrice`, ...), so a host can link each cell, not just the line, to something outside the grid (a document bounding box). Each field value carries `data-field-id`. Additive: existing one-argument handlers are unchanged.
- **LineItemEditor: Confirm button visible in the one-row table layout:** in the wide layout (row menu on the right) the line gutter is one row tall, so the stacked line number and status button were clipped and the "Confirm line N correctness" button (and the confirmed check) could not be seen. The gutter now lays them side by side with a 24px button (`data-layout="inline"` on the line cell); the stacked layout is unchanged.
- **PopoverDropdownMenu: item icons hidden from screen readers:** the item icon `<span>` now has `aria-hidden="true"`. Before, its Font Awesome private-use character was part of each item's accessible name, so assistive tech read out a stray glyph before the label. No visual change.
## [0.2.39] - 2026-11-19

- Date filter fixes
- datefilter changes
- sonarqube issues fixes
- GRID-152 filters and dropdown apply and clear button validation


## [0.2.38] - 2026-11-17

- Update existing export to selected cells export


## [0.2.37] - 2026-11-16

- fix(MixedReadWriteDataRow): info message never changes the row tone; doc notes; migration notes
- fix(PageHeader): keep 70px default as a minimum, add opt-in compact (DS 56px)
- fix: use output for select status, clarify changelog, test fit/box toggles
- chore: bump to 0.2.36 and add changelog section
- feat: DS parity for review screen components


## [0.2.36] - 2026-11-16
- **Migration notes for 0.2.36 (visible changes in an additive release).**
  - `DocumentReviewSplitView` rail is 76px wide (was 72px): reserve `padding-left: 76px` in the work-surface header row.
  - PDF viewer toolbar accessible names changed: the rotate button is "Rotate" (was "Reset rotation"); the fit button is named after the mode it switches to ("Fit to page" / "Fit to width"). Update tests or automation that find controls by name.
  - `PageHeader` looks the same by default (70px minimum, now growing when content wraps). The design-system 56px is opt-in through `compact`.
  - `MixedReadWriteDataRow`: an `info` message no longer changes the row tone, so it never replaces the tone of a warning or danger indicator beside it.
- **MixedReadWriteDataRow: match-row slots (ap-prototype `InlineInvoiceMatchingRow` parity).** New optional `statusIndicator` (an icon in the 14px slot before the value, independent of `indicator`, so a row can carry a confidence stroke and a match check / xmark together; it never sets the row tone) and `accessory` (content rendered inside the row after the message, inside the warning/danger frame when framed, e.g. a "Don't learn match" checkbox). `message.tone` now also accepts `'info'`: a plain strip under the row (muted text, bottom border, `circle-info` icon, `role="status"`) that never frames the row, for progress copy such as "Checking facility...". A value select can now be host-driven (server search over a large catalog, the ap-prototype `LargeDataSelect` pattern): `onSelectSearchChange` reports every search keystroke, opens the select even with no options, and shows `selectOptions` as given instead of filtering them; `selectStatus` (`loading` / `empty` / `error` / `minimum-query` + message) replaces the list with a status line (`error` as an alert). New export `MixedReadWriteDataSelectStatus`. Additive and backward-compatible. `@since 0.2.36`.
- **PdfViewerWithBoundingBoxes toolbar: kebab and rotate.** The kebab now renders only when it has something to do (collapsed controls, `overflowActions`, or an `onMoreActions` handler) instead of always showing a no-op button. The rotate button is labelled "Rotate" (it turns the page 90 degrees; it never reset rotation). The right-aligned controls use the DS 8px gap. `@since 0.2.36`.
- **DocumentReviewSplitView rail: DS geometry.** The toggle rail is the DS 76 x 60 cell (was 72px), the whole cell is the button, the chevron and file glyph sit centered 12px apart at 16px with no Font Awesome 7 fixed-width box (`--fa-width: auto`), and the right divider sits on the cell edge. Consumers reserve `padding-left: 76px` in their header row.
- **fix: dropdown menu item font.** `PopoverDropdownMenu` items and trigger labels fell back to `'Inter', -apple-system` when the host did not define `--lp-font-family`, while the rest of the library falls back to `'Nunito Sans', 'Open Sans', Arial`. Hosts that load Nunito but not Inter therefore showed non-portal menus in a system font. Both fallbacks now use the library-standard Nunito stack; size and weight are unchanged.
- **PageHeader: wrapped headers grow; optional design-system height.** `.lp-page-header` used a fixed `height: 70px`, so when the title and actions wrapped (narrow windows) the actions spilled out of the header over the content below. It is now `min-height: 70px`: identical to before until the content wraps, then it grows. New optional `compact` prop (default `false`) switches the minimum to the design-system `.page-header-inner` value, 56px, with the same 10px vertical padding. Existing hosts see no visual change unless they pass `compact`. `@since 0.2.36`.
- **PdfViewerWithBoundingBoxes toolbar: design-system parity (`.pdf-viewer-toolbar`).** The toolbar is a 60px bar with 20px side padding and a soft bottom shadow, sharing one baseline with the split view's rail. The document selector is `clamp(220px, 45%, 360px)` wide and 40px tall in body-small type; the page selector is 56px by 40px and shows the current page only (the "Page:" label is removed; its `aria-label` still carries "of N"). Both use a Font Awesome chevron instead of the `▾` text glyph. The selectors no longer use a `font` shorthand after their font-size (it reset both to the toolbar's 13px): the document selector is 12px regular and the page selector 14px semibold, as in the DS. Inline icon buttons are 40px (`size="md"`). The fit button now offers the other mode, matching the design system: in fit-to-width it shows `expand` / "Fit to page", in fit-to-page `arrows-left-right` / "Fit to width". The bounding-box toggle icon now matches its label (`eye-slash` while boxes are shown). `DocumentReviewSplitView`'s rail uses the `file` icon instead of `file-lines`. No props changed, but several accessible names change, so host tests or automation that look controls up by name need updating: the rotate button is "Rotate" (was "Reset rotation"), and the fit button's name now follows the mode it switches to ("Fit to page" / "Fit to width") instead of the current mode.
- **fix: SplitActionButton menu type matches other menus.** The chevron menu is non-portal, so its items rendered at the neutral 13px instead of the 14px, normal-at-rest, bold-on-hover type the portal menus use. The split button now applies the same item type to its own menu, so a split-button menu reads the same as an overflow menu beside it.
## [0.2.35] - 2026-11-11

- fix: address PR 70 review (should-fix items 5 to 9)
- chore: bump to 0.2.34, changelog, theme tokens, story title, React-only note
- refactor: split MixedReadWriteDataRow render helpers to cut cognitive complexity
- chore: remove unused useEscapeDismiss hook
- fix: address remaining Sonar issues (complexity, keys, a11y wrappers)
- fix: resolve Sonar issues on MixedReadWriteDataRow and LineItemEditor
- feat: MixedReadWriteDataRow and LineItemEditor row extensions (ap-prototype parity)


## [0.2.34] - 2026-11-11
- **MixedReadWriteDataRow (new, React only):** a label-and-value row for review screens. It supports read-only text, in-place editable values (text or masked `MM / DD / YYYY` dates with a calendar popover), a searchable value select, a label selector menu, an indicator icon or confidence stroke, and a validation message. Normalized commits come through `onValueCommit`. New exports: `MixedReadWriteDataRow`, `maskDateInput`, `resolveDateInput`, `isoToDateDisplay` and their types. It has no Web Component wrapper on purpose (see `index.ts`). `@since 0.2.34`.
- **LineItemEditor `rowExtensions`:** one optional object lets a host add row-menu items (with Font Awesome icons), indicator icons beside the line number, a field prefix, a full-width strip under a line, and row focus/active links, with no new editor props. Hosts should memoize the object. New export: `LineItemRowExtensions` and related types. `@since 0.2.34`.
- **LineItemEditor:** new `showCatchweight` option to show the Catch Weight column even when no line has a value, and a fixed reading-order record layout for the labelled small view.
- **InputField:** new `hideLabel` prop keeps the label as the accessible name but hides it visually. `@since 0.2.34`.
- **PopoverDropdownMenu:** items accept a `description` line under the label, and more icon codepoints were added. `@since 0.2.34`.
- **Changed behavior in LineItemEditor:** the row menu items "Remove line" and "Undo remove" are now "Delete line" and "Undo delete"; the column menu now follows the label; the `itemNumber` column is no longer monospace.
- **Fixes:** resolved SonarCloud issues on PR 70 (smaller render helpers, native `fieldset`, `output` and `dialog` elements, focusable options, token colors).
## [0.2.33] - 2026-11-10

- fix(LineItemEditor): address PR 69 review feedback
- fix(LineItemEditor): resolve SonarCloud issues on PR 69
- feat(LineItemEditor)!: replace ItemsTabPanel with a plan-driven AG Grid LineItemEditor
- feat(LineItemEditor): add engine="grid" option, LineItemEditor alias and LineItemGrid exports
- feat(LineItemGrid): add row menu, column menu, UOM/GL selects, footer buttons and tests
- feat(LineItemEditor): add plan-driven AG Grid line-item grid with column planner
- feat(GridCellEditors): add quiet editable cell and select adapters for AG Grid


## [0.2.32] - 2026-11-07
- **BREAKING: `ItemsTabPanel` is replaced by `LineItemEditor`.** One component now renders the line items: a plan-driven AG Grid editor that measures its own container and degrades through the width continuum (declared widths, floors, short headers, Qty / UOM merged, chips under the description, stacked records) from 200 px up. The props are the same as `ItemsTabPanel` except for the removals below. `LineItemEditorProps` replaces `ItemsTabPanelProps`.
  - **Removed props:** `containerWidth`, `fixedHeight`, `maxHeight`, `stackBelow`, `onContainerWidthChange`. The editor fills its parent's width; size the parent instead. The `stack-below` attribute of `<lp-line-item-editor>` is removed too.
  - **Removed exports:** `ItemsTabPanel`, `ItemsGrid`, `solveLayout`, `solveSchemaLayout`, `candidateFields`, `DEFAULT_LAYOUT_CONFIG`, the `Layout*` / `ColumnSizing` / `VisibleColumn` / `WorkSet` types, `GRID_COLUMNS`, `computeWorkSet`, and the `GridRow` / `GridCallbacks` / `CellErrors` / `GridColumn` types.
  - **Behavior:** cells are always-visible quiet inputs (UOM and GL are select cells) that commit on blur; Extended is derived and read-only. A line needing review shows a status icon in the line gutter that confirms it when selected (a green check afterwards). The per-line menu offers Remove line and Undo remove. The footer shows "Delete zero lines…" and "Delete all lines…" (each asks for confirmation and is disabled when nothing qualifies) and "Add a line". Zero lines are those whose quantity or extended price is 0.
  - **Add a line:** offered for the invoice preset only, as before (`ItemsTabPanel` already hid it for a custom `fields` schema; `SchemaAddRow` is still exported but the editor does not use it). When the host's `onAddLine` rejects, no phantom line is added and an inline error says the line was not added.
  - **Zero lines for a custom schema** are lines whose `subtotalSource` field is 0, so "Delete zero lines…" stays disabled when no field has that role. The bulk-delete confirmation names the rule and mentions Undo only when lines can be restored.
  - **Web component theming:** the UOM / GL select popup renders inside the component's shadow root, so `--lp-*` tokens set on the host reach it. The row menu still portals to `document.body` (shared `PopoverDropdownMenu` behaviour).
  - **Custom schemas keep working** through the same planner. The planner no longer knows any field names: each column's width, floors, optional presence and mismatch bump come from the field descriptor, and ordering comes from `semantics.layout` (`smallOrder`, `pop`, `stack`, `pairs`, `chipOrder`, `surplusSharer`, `mergeFloors`), with schema-derived defaults when a hint is omitted. New `FieldDescriptor` options: `shortFloor`, `smallFloor`, `optional`. New exports: `LayoutHints`, `buildPlanSpec`, `solveLineItemGridColumnPlan`, `lineItemGridDefaultFloor`, `lineItemGridBaseNeed`, `INVOICE_PLAN_SPEC` and the `LineItemGrid*` plan types.
  - **Invoice preset:** `invoiceSchema` now uses the design-system measurements and order, marks Extended `editable: false`, and marks Catch Weight `optional` (the column exists only while a line carries a value). The invoice plan reproduces the design-system golden plans exactly.
  - **Web component:** `<lp-line-item-editor>` renders the new editor. Edits still raise `lp-edit`.
  - **Storybook:** the stories moved from ORGANISMS / DataGrid / LineItemEditor to ORGANISMS / LineItemEditor, and each React story has a container-width input.
- **New `GridCellEditors` molecule:** `QuietEditableGridCell`, `QuietGridCellSelectTrigger`, `QuietGridCellSelectEditor` and `EditableGridCellSelect` for editable AG Grid cells. Inline styles are injected once per document or shadow root.
## [0.2.31] - 2026-11-05

-  fixed : Date filter alignment and fuctionality issue


## [0.2.30] - 2026-11-05

- feat(PdfViewer): make document selector a real SingleSelect dropdown


## [0.2.29] - 2026-11-04

- refactor(pdf): extract a shared PdfPages renderer used by FilePreview and the PDF viewer
- feat(ItemsTabPanel): add showHeader/showSubtotal props to hide built-in header and subtotal
- fix(PdfViewerWithBoundingBoxes): page number stuck at 1 for 2-page PDFs
- feat(FilePreview): use the NN% chip + slider zoom control (shared with the PDF viewer)
- fix(DocumentReviewSplitView): keep divider line full width over the rail cell


## [0.2.28] - 2026-11-04

- Fixed sonar issues
- Fixed sonar issues
- fix(a11y/sonar): use native <dialog open> for the zoom popover instead of role=dialog
- fix(pdf): ship text/annotation layer CSS inside the components (fixes duplicate plain text in consumers)
- Updated component as dynamic
- fix(DocumentReviewSplitView): draw rail separator as an overlay line so the tab bar can't overpaint it
- fix(PdfViewerWithBoundingBoxes): zoom slider steps by 10%; remove zoom-chip border
- feat(PdfViewerWithBoundingBoxes): replace zoom +/- with a NN% chip + slider popover
- Suggested change done
- Resolved sonar issues
- done changes related to Line Item Editor


## [0.2.27] - 2026-11-03

- docs(PdfViewerWithBoundingBoxes): reconcile README with today's changes for consumers
- fix(DocumentReviewSplitView): float the toggle, don't take a column (fixes work-surface misalignment)
- feat(PdfViewerWithBoundingBoxes): browser-style zoom coupled with fit presets
- fix(PdfViewerWithBoundingBoxes): size pages to the pane so PDFs aren't clipped
- refactor(PdfViewerWithBoundingBoxes): extract toolbar-control derivation (Sonar S3776 17->15)
- chore: trigger CI/Sonar re-run
- refactor(PdfViewerWithBoundingBoxes): extract page-tracking hook (Sonar S3776 17->~12)
- refactor(PdfViewerWithBoundingBoxes): reduce cognitive complexity (Sonar S3776)
- docs(PdfViewerWithBoundingBoxes): document built-in toolbar controls + responsive overflow
- feat(PdfViewerWithBoundingBoxes): responsive toolbar + 3 built-in controls + rail/separator polish


## [0.2.26] - 2026-11-03

- feat(DataGrid): name downloaded charts by grid and chart type


## [0.2.25] - 2026-11-03

- feat(a11y): close DS gaps — aria-expanded on pane toggle, aria-describedby on boxes
- fix(a11y/sonar): model resize handle as role="slider" to clear separator rules
- fix(a11y/sonar): make the resize divider a focusable separator, not a button
- feat(DocumentReviewSplitView): resizable document pane + multi-document demo


## [0.2.24] - 2026-11-02

- fix(a11y/sonar): resolve SonarCloud PR #60 findings in FilePreview and PdfViewerWithBoundingBoxes
- refactor(PdfViewerWithBoundingBoxes): dedup split-view stories to clear Sonar duplication
- feat(PdfViewerWithBoundingBoxes): add DS-aligned organism with functional zoom/rotate/page and custom toolbar actions


## [0.2.23] - 2026-11-02

- fix(PreviewControls): merge consecutive Array.push calls (Sonar)
- feat(FilePreview): responsive toolbar overflow + open-in-new-window
- feat(FilePreview): add inline presentation; DocumentReviewViewer inline by default


## [0.2.22] - 2026-10-30

- Fixed text filter clearing issue
- fix(DataGrid): resolve SonarQube findings for the date filter
- feat(DataGrid): compact date filter and number AND/OR to match prototype


## [0.2.21] - 2026-10-26

- GRID-154: ignore no-op filter keys in DataGrid floating filter


## [0.2.20] - 2026-10-26

- Update lp-ui-components empty states with DS
- feat(DataGrid): add design-system error state (grid-region-state parity)
- fix(BoundingBoxOverlay): use <section aria-label> instead of role=region
- fix(BoundingBoxOverlay): resolve SonarQube findings
- Fixed sonar issues
- Rename DropdownMenu to PopoverDropdownMenu and add LineItemEditor
- feat(DocumentReviewViewer): consume Veryfi bbox directly, add scroll-to-box
- docs(DocumentReviewViewer): add usage README
- feat(DocumentReviewViewer): add bounding-box visibility toggle (CR-02)
- feat(DocumentReviewViewer): PDF viewer with box overlay + two-way linking
- feat(BoundingBoxOverlay): add confidence-tinted box overlay primitive


## [0.2.19] - 2026-10-22

- Fixed header title font weight
- Fixed sonar issues
- Fixed sonar issues
- Fixed sonar issues
- lp-ui-component LargeDataSelect created


## [0.2.18] - 2026-10-22

- Implement horizontal scroller and remove agent files
- Add icon support and JS config property to <lp-button> (additive)
- feat(FilePreview): add PDF/image previewer molecule
- Suggested change done
- Resolved sonar issue for duplicate code
- Component: SplitActionButton created


## [0.3.0] - 2026-10-20

- **`<lp-button>` icons + JS `config` property (additive, no breaking changes).** The `<lp-button>` web component can now reach every `Button` prop so plain-HTML and framework consumers (e.g. OnCare / Angular) get the same icon buttons Hybrent gets from the React `Button`.
  - New JS **`config`** property (`LPButtonConfig = Partial<ButtonProps>`), mirroring `<lp-data-grid>`'s `config`: assigning a new object replaces the previous one (no deep merge) and re-renders. **Precedence:** `config` values override the matching attribute, which overrides the React default. `config.children` (a string) overrides `textContent`. `config.onClick` is stored as the user click handler, and the `button-click` CustomEvent (`bubbles`, `composed`) still fires on every click on top of it. New export: `LPButtonConfig`.
  - New HTML attributes mapped in the web component: `icon` → `icon`, `icon-only` → `iconOnly` (true when `''` or `'true'`), `icon-position` → `iconPosition` (`leading` default / `trailing`), `size` → `size` (`sm`/`md`/`lg`; absent passes `undefined` so the React default applies). The host element's `id` is left on the host and never copied into the shadow DOM; the inner element's id is set only when `config.id` is given.
  - Font Awesome CSS is now injected into the `<lp-button>` shadow root so `fa-solid` / `fa-regular` / `fa-classic` glyphs render, reusing the existing `injectFA` / `injectFAIntoShadow` helper. It is injected **only when an icon is set** and at most once per shadow root, so icon-free buttons stay byte-identical to before and the FA rules (scoped to `.fa*`) never touch `.lp-button*`.
  - Development-only `console.warn` when an icon-only button has no accessible name (`aria-label` / `ariaLabel`); stripped from production builds.
  - Fully backward compatible: the React `Button` is unchanged; every existing attribute keeps its current behaviour and defaults (`variant=primary`, `type=button`); an `<lp-button>` with no new attribute and no `config` renders identical DOM to before (covered by tests).

- DataGrid empty states now match the design-system grid region state (`grid-region-state`), replacing AG Grid's plain "No Rows To Show" text. **No data** (empty dataset): box-open icon, "No records yet", "Rows will appear when data is available.". **No results** (filters removed every row): magnifying-glass icon, "No matching results", "Clear filters or adjust the search terms." and a **Clear Filters** text button that clears every column filter and returns keyboard focus to the first header. Both are centered in the grid body (24px primary icon in a 30px box, 14px/800 title, 12px/700 muted body, 13px Clear Filters label, 10px gap, 420px max width) with the header, floating filters and the `0 / 0` pagination footer still visible; panels use `role="status"` + `aria-live="polite"` and never take focus. Works in React and `<lp-data-grid>`. New `emptyState` prop (`DataGridEmptyStateConfig`) overrides the icon, title, body or action per state (`null` hides a part); new `onEmptyStateAction` callback and `<lp-data-grid>` `empty-state-action` event (`{ state }`). New exports: `DataGridEmptyStateKind`, `DataGridEmptyStateAction`, `DataGridEmptyStateContent`, `DataGridEmptyStateConfig`, `DataGridEmptyStateActionEvent`. Consumer `gridOptions.overlayNoRowsTemplate`, `noRowsOverlayComponent`, `overlayComponent` or `overlayComponentSelector` still take over unchanged.
  - Empty-state panel matched against the design system's runtime AG Grid (side-by-side computed styles): title/body typography, 13px action label, icon box, panel min-height/radius. Floating filters and the zero-row pagination footer stay visible, as in the design-system contract; Clear Filters remains clickable.
  - `noRowsMessage` (and the `no-rows-message` attribute) is deprecated: it still sets the no-data title, but its default changes from "No rows to display" to the design-system "No records yet".
  - Fixed: `noRowsMessage` was injected into the grid as unescaped HTML with a hardcoded inline color.
  - Fixed: Font Awesome icons rendered by `<lp-data-grid>` (e.g. row-action icons) were blank because FA's CSS did not reach the shadow root; the element now injects it.

- DataGrid pagination footer now matches the design system. It is still AG Grid's native footer (AG Grid keeps paging state, keyboard handling and the rows-per-page list), restyled and checked side by side against a live render of the design system: 61px white band with a top divider, `Showing 1 – 50 of 122` on the left, then `Rows per page:`, the size selector (muted value and caret), 40px bordered page buttons with primary-blue chevrons and a `1 / 3` indicator (current page primary, divider and total muted), all with the design system's 8px pager corners (`--lp-datagrid-pagination-radius`) and its focus treatment (3px focus shadow on the selector; 2px primary outline on the page buttons and the page input). The rows-per-page list has 40px rows and no check; AG Grid's highlight (the current size when it opens, then the pointer or arrow keys) is bold primary blue on a faint fill, as in the design system; the list text follows the grid density, and it opens above a footer at the bottom of the viewport or a short grid. Controls wrap on narrow grids; with zero rows the indicator reads `0 / 0` instead of `1 / 0`. Works in React and `<lp-data-grid>`. Defaults apply only when the consumer sets none: `paginationPanels` (`rowSummary`, `pageSize`, `pageSummary`) and the `localeText` keys `pageSizeSelectorLabel`, `ariaPageSizeSelectorLabel` and `to`; consumer `paginationPanels`, `localeText`, `getLocaleText`, `postProcessPopup` and `suppressPaginationPanel` always win. Page size, page-size choices and whether a grid is paginated are unchanged. New `paginationLabels` prop (`DataGridPaginationLabels`: `rangePrefix`, `pageDivider`) to translate the `Showing` prefix and `/` divider; also through `<lp-data-grid>` `config`
- **DataGrid row actions (GRID-111 / FR-08):** opt-in pinned-right 3-dot (⋮) actions menu on every row via a new `rowActions` prop (`DataGridRowActionsConfig`). Each action supports **both** redirect styles — `getHref(row)` renders a real `<a href>` (open-in-new-tab, copy link, middle-click all work) and/or `onSelect(row)` runs a callback — plus optional `icon`, `destructive`, and per-row `hidden(row)` / `disabled(row)` predicates (permission gating stays in the parent app). `rowActions` also accepts `width` (actions column width, default 40), `align`, `itemHeight`, and `getRowLabel` (per-row accessible label). Omit the prop and the grid is unchanged — existing behavior is untouched (FR-08.2). Works in React and in `<lp-data-grid>` via `config.rowActions`, which re-dispatches a `row-action` CustomEvent (`{ actionId, row }`) so plain-HTML consumers can respond to callback-style actions. New exports: `DataGridRowAction`, `DataGridRowActionsConfig`.
- **DropdownMenu** additions supporting row actions, all opt-in so existing usages are unchanged: `href`/`target` on items (renders a real anchor instead of a button); a `portal` prop that renders the open menu in a `document.body` portal with fixed positioning so overflow containers (e.g. AG Grid cells) can no longer clip it; and an `itemHeight` prop. The icon (`triggerType: 'icon'`) trigger renders three evenly-spaced square dots (sized in absolute px with `flex` guards so a host's CSS can't shrink them); it has no background on hover, and on open shows a subtle grey square (no radius) bordered box that fills the cell width. Portal menu items are Nunito Sans 14px in the brand color, normal weight at rest and bold on hover.
- Fixed the row-actions menu scrolling the page to the top when opened: the portaled menu is `position: fixed`, so focus now uses `focus({ preventScroll: true })` on open, close, and keyboard navigation.
- Fixed the `getHref` row-action item showing the host app's global link underline/color (the portaled menu lives in the host light DOM); anchor items now force no underline and the design-system text color. Fixed the hover background not filling the full item (`box-sizing: border-box`) and the AG Grid cell hover highlight showing behind the ⋮ (suppressed on the actions column).
- DataGrid link columns: new built-in AG Grid column type `link` — set `type: 'link'` on a column (combinable, e.g. `type: ['link', 'rightAligned']`; works in detail grids and alongside consumer `gridOptions.columnTypes`). Sorting, filtering, export and copy use the cell value like any other column. `linkConfig` controls the URL (`href` function or `'/items/{id}'` template, `hrefField`, or the cell value by default), the label, `target: '_blank'` (adds `rel="noopener noreferrer"` and a screen-reader hint) and an `onClick` handler for SPA routing. `linkConfig.renderContent` renders custom content (icons, badges) inside the link while keeping URL safety and click handling. Unsafe URLs (`javascript:`, `data:` …) and empty values render as plain text. Link clicks don't trigger row click or row selection, and dragging from a link selects a cell range (charts work with link columns). New exports: `LinkCellRenderer`, `LINK_COLUMN_TYPE_DEF`, `sanitizeLinkHref`, `LinkColumnConfig`, `LinkCellContext`, `DataGridColumnType`
- Row Size panel: "Reset to recommended" now matches the design system exactly (no vertical padding, Nunito Sans fallback font instead of Inter)
- DataGrid column menu: "Reset columns" renamed to "Reset Columns", matching AG Grid's native label
- DataGrid column menu now matches the design system pixel-for-pixel (183×325 at Compact): command font and size follow the theme density tier, native menu surface, section-label padding no longer widens the menu
- Restored "Reset entire view" in the governed column menu (`resetView` capability, `onResetView` action); default clears filters, resets columns, and returns row size to Compact
- "Reset columns" with `columnMenuActions={true}` now resets column state (previously a no-op)
- Row Size panel now anchors to the clicked header of its own grid; with several grids on a page sharing column ids it could open under another grid
- **BREAKING (icons):** all icons now use the Font Awesome **Classic** family (`"Font Awesome 7 Pro"`) at the design-system weight (Solid, 900) instead of Sharp. `Icon` defaults to `variant="solid"` (was `regular`); `regular`/`light`/`thin` remain available. `--lp-font-family-icon` / `FONT_FAMILY_ICON` now point at the Classic family; new `--lp-font-weight-icon` / `FONT_WEIGHT_ICON` (900).
  - **Migration:** replace your app's Sharp `@font-face` rules with Classic ones: family `"Font Awesome 7 Pro"`, `fa-solid-900.woff2` at weight 900 (plus `fa-regular-400.woff2` etc. if you use other variants). See README "Icon Font Setup". Consumer `fa-sharp …` class strings passed to `Button`'s `icon` prop should become `fa-classic fa-solid …`.
- Fixed DataGrid column-chooser close icon and row-group expand/collapse chevrons rendering blank (the glyph escapes were swallowed by the JS template string)


## [0.2.17] - 2026-10-21

- conflicts resolved
- remove edit button on scroll
- FR-08 FR-10 ui changes
- FR-08 & FR-10 css alignments


## [0.2.16] - 2026-10-20

- Update empty states in ag grid
- GRID-138: pin text filter operators (DEFAULT_TEXT_FILTER_OPTIONS) so AG Grid default changes cannot affect us; consumers can still override per column
- feat: DataGrid design-system empty states (no-data / no-results)
- GRID-138: suppress header filter button + active-filter icon, close set-filter popup on apply, persist Reset Columns
- GRID-138: resolve category summary label from filterParams.valueFormatter (not colDef top-level)
- GRID-138: match demo set-filter popup (white card, native search, 40px rows) and show label not id in category summary
- GRID-138: category (set filter) floating control matching the demo
- GRID-138: match demo filter popup tint and floating-filter focus glow
- GRID-138: text filter operators, AND/OR, and column-filter footer


## [0.2.15] - 2026-10-19

- Add pagination component resign
- action button alignment
- css change
- ui updated in FR-08
- GRID-111 FR-08 refine row-actions trigger styling and changelog
- edit width udpate
- change log
- sonar qube issues resolved
- GRID-141 FR-08 GRID-111 edit from grid
- GRID-141 edit from the grid


## [0.2.14] - 2026-10-16

- GRID-112: floating-filter clear control (demo parity)


## [0.2.13] - 2026-10-15

- Add link type column


## [0.2.12] - 2026-10-14

- Fixed row size issue
- Fixed line height issue in page header.


## [0.2.11] - 2026-10-14

- Fixed DataGrid "Row Size" panel opening mis-positioned or clipped when the grid sits inside a `transform`, `overflow` or other containing-block / stacking-context ancestor. The panel is now portaled to `document.body` (carrying its own `<style>` block, so it stays styled from the `<lp-data-grid>` shadow root), anchored beneath the column menu button, flips above when there is no room below, clamps to the viewport, and follows the trigger on scroll, resize and row-size changes until dragged. Escape-close and focus restore are unchanged. New optional `RowSizePanel` props: `anchorElement`, `portalContainer`
- Fixed PageHeader line height


## [0.2.10] - 2026-10-14

- FIxed row size placement and icons issue


## [0.2.9] - 2026-10-14

- Fixed font size and weight issues


## [0.2.8] - 2026-10-13

- FIxed sonar cloud issues
- FIxed sonar cloud issues
- FIxed duplication
- FIxed duplication in stories
- FIx density issues in ag grid
- Create custom column menus and row size


## [0.2.7] - 2026-10-13

- GRID-121 lp-ui chart impelmentation
- GRID-121 sonarqube issues fixed
- GRID-121 FR-13 Lp-UI - FR-13 Charts


## [0.3.0] - 2026-10-08

### Added
- **DataGrid Integrated Charts (GRID-116 / GRID-121)** — opt-in per grid with the new `charts` prop
  (`boolean | DataGridChartsConfig`). Users select cells → right-click → **Chart Range** → chart type. Works in React
  and in `<lp-data-grid>` (`config.charts`), including inside Shadow DOM.
  - `charts.chartTypes` limits the chart types offered (AG Grid `ChartType` ids, e.g.
    `['bar', 'stackedBar', 'normalizedBar', 'scatter', 'bubble', 'heatmap', 'pie', 'donut']`). Omit for all types.
    Unknown ids are ignored with a development warning; a list with no valid id turns charts off and logs an error.
  - **Chart All Rows** right-click item (opt-in, `charts.chartAllRows: true`) charts every displayed row (after
    filters and sorting) without a selection, with the same chart types as Chart Range.
  - Chart windows use one LP theme built from the design-system palette; Settings / Data / Format panels and image
    Download are available.
  - The chart code (`ag-charts-enterprise`) is loaded on demand the first time a chart grid mounts; the grid shows a
    loading state meanwhile. If it fails to load, the grid renders without charts, logs the error and calls the new
    `onChartsError` callback (`charts-error` event on `<lp-data-grid>`).
- **`selectionAggregation` prop** — status bar with Sum, Average, Count, Min and Max of the selected cells, with or
  without charts.
- New exported types: `DataGridChartType`, `DataGridChartsConfig`.
- New dependency: `ag-charts-enterprise@14.0.2` (exact pin, matches `ag-grid-enterprise@36.0.2`). Covered by the
  existing AG Grid Enterprise license key.

### Behaviour notes
- Grids without `charts` / `selectionAggregation` are unchanged.
- On grids with `charts` or `selectionAggregation`, cell focus is on and in-cell text selection is off (copy with
  Ctrl+C or the right-click Copy items). Explicit `suppressCellFocus` / `enableCellTextSelection` props are overridden
  with a development warning; `gridOptions` still wins.
- The right-click menu on chart grids is Copy, Copy with Headers, Chart Range, Export (plus Chart All Rows when
  enabled). A consumer
  `gridOptions.getContextMenuItems` replaces it.
- Changing the allowed chart types, `chartAllRows` or `selectionAggregation` recreates the grid.
- With every chart type allowed, AG Grid's own Chart Range menu is used unchanged. With `chartTypes` set, Chart Range is
  an LP menu item with the same layout (works around AG Grid 36 dropping the Line and Funnel submenus).
- AG Grid keeps menus and the chart window inside the grid: on short grids the submenu is clipped and the chart window
  is capped at 75% of the grid size (default 850 x 470).

### Fixed
- `<lp-data-grid>`: drag-selecting cells now works inside Shadow DOM.
- Chart grids: the right-click menu now closes when clicking empty page space below the content.
- Bundle: the DataGrid chunk grows by about 100 kB gzip (AG Grid's own chart, cell-selection, context-menu, clipboard
  and status-bar modules, which cannot be split out of `ag-grid-enterprise`). `ag-charts-enterprise` (about 690 kB
  gzip) is a separate lazy chunk and is never downloaded by plain grids.

## [0.2.6] - 2026-10-08

- Fixed vite config
- Created common page header
- GRID-67 use nullish-coalescing assignment for ResizeObserver polyfill (sonar S6606)
- GRID-67 use direct undefined comparison in ResizeObserver polyfill (sonar S6638)
- GRID-67 move Chart changelog entry under 0.2.2
- GRID-67 regenerate lockfile with ag-charts on v0.2.2 base
- sonarqube issues fix
- GRID-67 comment implementation
- GRID-67 implement ag-charts in lp-ui


## [0.2.2] - 2026-09-10

### Added
- **`<lp-chart>` — new config-driven Chart component** wrapping `ag-charts-community`.
  Ships as a framework-agnostic Web Component (Custom Element); consumers pass a single
  `LpChartConfig` object via the `.config` property. Supports bar (vertical/horizontal),
  pie, and line charts, multi-series, and a `chart-click` event (plus an `onClick` config
  callback). `ag-charts-community` is bundled, so consumers do not install it separately.
  - Charts render with the Convergence design-system palette and typography by default
    (`LP_CHART_THEME`, mapped from `--lp-*` tokens); a consumer-supplied `theme` is merged
    on top.
  - Register via `import 'lp-ui-components/chart'` or `registerChartElement()`.
  - Web-Component-only by design (rationale documented in the component's `index.ts`).

### Changed
- Bumped TypeScript `lib` target to `ES2022` (build-wide) to satisfy ag-charts type references.

### Fixed
- Fixed sonar cloud issues
- Update select icons with regular icons
- Worked on ag grid custom filters on header and column


## [0.2.1] - 2026-08-19

### Fixed
- Fixed sonar cloud issues
- Fixed sonar cloud issues
- Fix sonar cloud issues
- Fixed sonar cloud issue
- Add row expandable in ag grid
- Fixed sonar could issues
- Fix sonar cloud issues
- Fix manage columns and page size double request issue.


## [0.2.0] - 2026-08-03

### Fixed
- **DataGrid server-side pagination — one page now costs one request.** AG Grid treats
  `paginationPageSize` and `cacheBlockSize` as independent options and never checks that they
  agree, so a 20-row page with a 10-row block silently issued two `getRows` calls (seen by the
  server as "page 1 size 10" and "page 2 size 10"). DataGrid now derives the block size from the
  effective page size.
  - Applied at **grid creation**, so a page size restored from persisted state is correct on its
    very first fetch. An event-driven fix could not do this, because no event fires on a restore.
  - Applied again whenever the page size changes at runtime.
  - Retention is pinned to exactly one page, so scrolling within a page no longer purges and
    refetches rows already on screen.
  - No `refreshServerSide` call is issued after a block-size change. Setting `cacheBlockSize`
    already resets AG Grid's store, so an explicit refresh doubled every request.
- **Column visibility is no longer reset by an unrelated re-render.** This is the root cause of
  revealed columns reverting to hidden after a sort.

  AG Grid's React wrapper diffs grid options by reference only:

  ```js
  if (prevProps[propKey] !== propValue) { changes[propKey] = propValue; }
  ```

  and applies the result with `force: true`, so property listeners fire even when the value is
  deep-equal. `defaultColDef` is registered against AG Grid's `recreateColumnDefs`, which
  rebuilds every column from its colDef and therefore re-applies `hide`. Handing AG Grid a
  new-but-identical `defaultColDef` object is enough to silently un-reveal every column the user
  revealed — arriving as source `gridOptionsChanged`, which is intentionally not reported to
  consumers, so the loss was invisible from the outside.

  DataGrid produced a fresh `defaultColDef` on **every** render, for two independent reasons:
  - `defaultSortingOrder = ['asc','desc']` as an inline default parameter — a new array whenever
    the consumer omitted the prop, invalidating the `defaultColDef` memo.
  - the memo depended on `gridOptions?.defaultColDef`, which is a new object whenever the
    consumer passes `gridOptions` as an inline literal — the documented usage. No `useMemo` can
    fix this, since the dependency itself is unstable.

  `defaultColDef` now keeps a stable reference while its contents are unchanged, compared by
  value with one level of array comparison. `cellRenderers` gained a module-level default for
  the same reason.

  A changed `defaultColDef` also snapshots the layout before the recreate, alongside the
  `columnDefs` trigger. Guarding `columnDefs` alone was not enough: the layout was already lost
  by the time a later rebuild took its snapshot — and the restore then faithfully re-applied the
  damaged state.
- **DataGrid column layout no longer lost when `columnDefs` are replaced.** AG Grid re-applies
  `hide` from each colDef on rebuild, so a column the user revealed disappeared again whenever
  colDefs were derived from async data — filter options, permissions, feature flags. The loss
  surfaced at a moment that looked unrelated to the user, typically after a sort or page change.
  DataGrid now snapshots the live layout immediately before the rebuild and restores it
  afterwards.
  - Consumers need no wiring for this: it works with or without `columnState` /
    `onColumnStateChanged`.
- **A `columnDefs` rebuild no longer re-applies an unchanged `columnState`, discarding the user's
  live layout.**

  Keying the skip check on colDef identity meant that replacing `columnDefs` with an unchanged
  `columnState` re-applied the prop. A prop is only as fresh as the consumer's last save, and
  persistence is typically debounced and filtered by action type — so any change the user made
  since was silently reverted.

  Precedence is now explicit:
  - `columnState` **content** changed → apply it (consumer intent).
  - Only `columnDefs` rebuilt → restore the layout captured immediately before the rebuild,
    which already reflects the prop plus anything the user did afterwards.

  This holds regardless of how the consumer classifies or filters `onColumnStateChanged`
  actions, so a preference cannot be lost by an action string being reported as `'api'`.
- **`onColumnStateChanged` no longer downgrades a user action to `'api'`.** AG Grid emits several
  column events per gesture and DataGrid coalesces them into one report. It previously kept the
  *last* source seen, so a trailing event (a resize or sort accompanying the change) could report
  a genuine `'visibility'` change as `'api'` — which consumers filtering on user intent then
  discarded, silently losing the preference. The most significant action in a batch now wins.
  - Sizing and sorting sources (`uiColumnResized`, `uiColumnSorted`, `sizeColumnsToFit`,
    `autosizeColumns`, `autosizeColumnHeaderHeight`, `uiColumnExpanded`) are treated as internal,
    since none can change visibility, pinning or order.
  - `uiColumnDragged` is now mapped to `'move'`.

### Added
- **DataGrid `onPageSizeChanged`** — fires only on a genuine user change, never on the initial or
  restored page size. Replaces the hand-rolled `onPaginationChanged` guard that consumers wrote.
- **DataGrid `onPageChanged`** — fires on user navigation with a **0-based** page index, matching
  `paginationGetCurrentPage()` and `initialState.pagination.page`. Prefer it over deriving the page
  from `request.startRow`, which is only correct when one page equals one fetch.
- Development-only warnings when a supplied `cacheBlockSize` or `maxBlocksInCache` is overridden,
  or when `paginationAutoPageSize` prevents the sync. Stripped from production builds.
- Opt-in column-state diagnostics: set `window.__LP_DATAGRID_DIAG__ = true` to trace which AG
  Grid source arrived, which branch the layout effect took, and whether an `applyColumnState`
  actually changed anything. This area is hard to observe: the resets arrive as internal sources
  that are deliberately not reported, and under jsdom revealing a column that is `hide: true` in
  its colDef is silently ignored by both `setColumnsVisible` and `applyColumnState`.

### Changed
- **Behaviour change**: when a grid is paginated with a `serverSide` or `infinite` row model,
  `cacheBlockSize` and `maxBlocksInCache` are now controlled by DataGrid. Values supplied through
  `gridOptions` are overridden. Client-side grids, non-paginated grids, and grids using
  `paginationAutoPageSize` are untouched.
- Consumers may now delete their `cacheBlockSize`, `maxBlocksInCache` and hand-rolled
  `onPaginationChanged` wiring. **Upgrade before removing it** — deleting that wiring while an
  older version is installed leaves `cacheBlockSize` at AG Grid's default of 100.

## [Unreleased]

### Added
- **RadioField** component — mutually exclusive choice set atom
  - 20px circular indicator, green (#23890b) selected state
  - Focus ring, error state, disabled state
  - Native `input[type="radio"]` with proper `name` grouping
  - Web Component: `<lp-radio-field>`
- **Tooltip** component — short explanatory text molecule
  - Dark surface (#31374a), 6px radius, 12px font
  - Collision-aware positioning (top/right/bottom/left)
  - Shows on hover (200ms) and keyboard focus, hides on Escape
  - Web Component: `<lp-tooltip>`

## [0.1.39] - 2026-07-30

- Generate declaration using scripts


## [0.1.38] - 2026-07-30

- Add default duration on error notification
- Fix manage columns issue column


## [0.1.37] - 2026-07-27

- Update column visibility updates
- Fix column reset flow


## [0.1.36] - 2026-07-27

- Make drawer and update icons for all types of icon


## [0.1.35] - 2026-07-23

- Update ag-grid


## [0.1.34] - 2026-07-22

- Fix header filters


## [0.1.33] - 2026-07-22

- Register required modules


## [0.1.32] - 2026-07-22

- Upgrade ag-grid versions and made changes accordingly


## [0.1.31] - 2026-07-21

- Add page size support in initial state


## [0.1.30] - 2026-07-21

- Fix intial pagination issue


## [0.1.29] - 2026-07-21

- Fix initialState working


## [0.1.28] - 2026-07-21

- Add enterprise license in build process


## [0.1.27] - 2026-07-21

- Add prop to refresh data grid.


## [0.1.26] - 2026-07-21

- Fix data grid issues
- Remove unwanted props


## [0.1.25] - 2026-07-20

- Make default server side rendering as false
- Fixed sonar issues
- FIx server side pagniation
- FIxed duplications
- Fix sonar cloud issues
- Remove unwanted css
- Refactor data grid
- Revert "feat(datagrid): bypass client-side filtering for server-side pagination"


## [0.1.24] - 2026-07-16

- feat(datagrid): bypass client-side filtering for server-side pagination


## [0.1.23] - 2026-07-16

- Feat/datagrid defaults and date filter
- fix(DataGrid): correct date filter comparator to match AG Grid docs
- fix(DataGrid): date filter - add browserDatePicker, fix comparator for date-only mode


## [0.1.22] - 2026-07-16

- feat(DataGrid): add suppressMultiSort, defaultSortingOrder, date filter props; update defaults
- feat(DataGrid): add suppressMultiSort, defaultSortingOrder, date filter props; update defaults
- Update file upload export
- Update package-lock.json


## [0.1.21] - 2026-07-16

- feat(DataGrid): add suppressMultiSort and defaultSortingOrder props, update defaults


## [0.1.20] - 2026-07-15

- Fix datagrid height issue


## [0.1.19] - 2026-07-15

- fix(Button): set font-size to 12px for sm size variant
- feat(Tabs): add optional count badge to tab items
- Fix sonar issues
- Fix sonar cloud issues
- Fix sonar cloud issues
- fix(select): close dropdown on outside click, prevent scroll-back


## [0.1.18] - 2026-07-09

- Update comments
- Match checkbox design
- Add tooltips in checkbox tree


## [0.1.17] - 2026-07-09

- Update button styling


## [0.1.16] - 2026-07-09

- refactor(DataGrid): fix SonarCloud quality gate issues in stories
- fix(DataGrid): use onGridReady for initial sort in story to prevent sort lock
- docs(DataGrid): update stories for filter debounce and suppressMultiSort
- fix(DataGrid): add debounce to text floating filter and merge gridOptions.defaultColDef
- Pinning GH action versions.
- fix: wrap useToggle calls in proper React components for hook rules
- Update dev-storybook-pipeline.yml
- refactor: extract useDropdown hook from MultiSelect to reduce cognitive complexity
- refactor: fix SonarQube code smells — reduce cognitive complexity and nesting
- docs: add v0.5.0 DataGrid props docs/stories, remove Enterprise-only props
- refactor: restructure components into atomic design hierarchy


## [0.1.15] - 2026-07-07

- feat(DataGrid): add filterPlaceholder prop for per-column placeholder text
- refactor(DataGrid): extract applyFilterConfig to reduce cognitive complexity
- refactor(DataGrid): replace FloatingFilterHelper with custom TextFloatingFilter component
- feat(DataGrid): default text filter to single 'Contains' condition
- refactor(FloatingFilterHelper): remove custom clear button, keep placeholder only
- fix(FloatingFilterHelper): broaden input selectors and add multiple retry scans
- Update package-lock


## [0.1.14] - 2026-07-07

- align elevation z-index and expand icon map to design-system
- Match style with design systems
- Merge branch 'main' of https://github.com/Procurementpartners/lp-ui-components into feat/datagrid-filter-options-and-overlay-fixes
- fix(DataGrid): preserve no-rows overlay when loading completes with empty data
- feat(DataGrid): add textFilterOptions prop and fix placeholder reliability


## [0.1.13] - 2026-07-06

- Render custom actions button
- fix(DataGrid): make ag-cell-wrapper and ag-cell-value full width


## [0.1.12] - 2026-07-02

- feat(DataGrid): update comfortable density tier dimensions
- revert(Tag): remove Tailwind border override changes
- fix(DataGrid): show floating filter on first data column
- fix(Tag): prevent Tailwind preflight from overriding border-color


## [0.1.11] - 2026-06-30

- feat: add WebComponent stories for Icon, FileUpload, TextareaField
- fix: remove @layer lp-components, refactor complexity, consistent storybook titles


## [0.1.10] - 2026-06-29

- feat: add CheckboxTree component
- fix(Tag): prevent Tailwind preflight from overriding border-color


## [0.1.9] - 2026-06-29

- fix(tag): remove default margin reset to allow external spacing utilities
- fix(datagrid): remove default column flex and minWidth to respect explicit widths
- feat(Modal): add footer prop for custom footer JSX + stories
- refactor(DataGrid): migrate CSS to inline style block for Shadow DOM compatibility
- chore: remove .npmrc from git tracking (already in .gitignore)
- chore: add Prettier + EditorConfig + .gitattributes for cross-platform formatting
- fix: wrap component CSS in @layer lp-components for Tailwind override support
- refactor: token alignment, SonarQube fixes, FileUpload redesign
- docs(steering): add Shadow DOM compatibility section
- docs(steering): add Component Styling section to project-conventions
- refactor(Tag, Icon, Button, InputField): align to global --lp-* token references
- refactor(FileUpload): migrate inline styles to CSS classes
- refactor(DateRangePicker): migrate inline styles to CSS classes
- refactor(Tooltip): migrate visual styles to CSS classes, keep position inline
- refactor(Modal): migrate inline styles to CSS classes
- refactor(Toast): migrate inline styles to CSS classes
- refactor(Tabs): migrate inline styles to CSS classes
- refactor(Checkbox, Radio, Switch, Alert, Breadcrumb): migrate inline styles to CSS classes
- refactor(MultiSelect): migrate inline styles to CSS classes with global tokens
- refactor(SingleSelect): migrate inline styles to CSS classes with global token layer
- refactor(TextareaField): migrate inline styles to CSS classes with custom properties


## [0.1.8] - 2026-06-23

- fix: register ColumnApiModule to prevent sort crash in IIFE bundle
- refactor(InputField): migrate inline styles to CSS classes with custom properties
- refactor(Button): migrate inline styles to CSS classes with custom properties


## [0.1.7] - 2026-06-23

- refactor(Tag, Icon): migrate inline styles to CSS classes with custom properties


## [0.1.6] - 2026-06-23

- docs: add server-side filtering story demonstrating onFilterChanged API pattern
- fix(DataGrid): register missing AG Grid modules, fix row styling/editing/sorting
- docs: add getRowClass story demonstrating per-status row styling


## [0.1.5] - 2026-06-23

- fix(MultiSelect): dropdown width matches trigger width instead of fixed 250px
- fix(MultiSelect): scale count badge and chevron proportionally to size
- Update dev-storybook-pipeline.yml
- Update .npmrc
- update: add auth token details
- Update dev-storybook-pipeline.yml
- Create dev-storybook-pipeline.yml
- fix(MultiSelect): match convergence-ui.css design exactly from ap-prototype
- feat: add MultiSelect component adapted from ap-prototype LargeDataSelect
- docs(steering): add Component Sizing section with size prop implementation guide
- fix(SingleSelect): add portal prop to escape overflow:hidden in AG Grid cells
- fix: add missing build entries for AlertInlineMessage, CheckboxGroup, RadioGroup, TextareaField
- feat(DataGrid): expose row styling, pinning, drag, editing, sorting, and callback props
- docs: add size prop to Storybook stories for Button and SingleSelect
- feat: add ComponentSize token (sm/md/lg) and dynamic source in Storybook


## [0.1.3] - 2026-06-19

- Update release script
- feat: add FileUpload component with drag-and-drop and validation
- refactor(Tooltip): further reduce component cognitive complexity
- refactor(Tooltip): reduce calculatePosition complexity from 19 to ≤15
- fix: resolve SonarQube issues in DataGrid stories and SetFilter
- refactor(Tooltip): reduce cognitive complexity from 23 to ≤15
- fix: resolve SonarQube code smells and accessibility issues
- Update aidlc docs
- feat(Icon): add Icon component and migrate inline SVGs to Font Awesome 7 Sharp
- fix: use inline SVG icons in AlertInlineMessage instead of Font Awesome glyphs
- feat: add AlertInlineMessage, CheckboxGroup, and RadioGroup components
- feat: add TextareaField component with web component wrapper and stories
- docs: add token setup, permissions, and host app consumption guide to README
- feat(Button): add icon, iconOnly, and iconPosition props
- fix(Toast): evict oldest toast when max is exceeded instead of queuing
- docs(Toast): update stories with full API reference, dismissAll, and dismissOnClick demos
- feat(Toast): add dismissAll() to clear all toasts at once
- feat(Toast): add dismissOnClick and showDismissButton props
- fix(Toast): smooth enter and exit animations
- feat(Toast): add toast notification molecule component
- fix(CheckboxField): use inline SVG for check/minus glyphs instead of Font Awesome
- feat(CheckboxField): add checkbox field atom component
- fix(Tooltip): hide on scroll and resize per design-system spec
- feat(Tooltip): add trigger prop (hover/click/focus) + fix Docs page positioning
- fix(Tooltip): relax collision detection to respect requested placement
- docs(Tooltip): update stories with container prop documentation and portal story
- feat(Tooltip): container prop for optional portal target
- feat(Tooltip): portal to document.body to escape overflow: hidden containers
- fix(Tooltip): center alignment — use width: fit-content on wrapper span
- fix(Tooltip): position off-screen until calculated, reset on hide
- fix(Tooltip): add arrow pointer and eliminate positioning flash
- fix(Tooltip): use wrapper span instead of cloneElement for React 19 compatibility
- feat(Tooltip): add tooltip molecule component
- feat(RadioField): add radio field atom component
- Update versions
- docs: update README with correct package name, usage examples, and component inventory
- fix: generate TypeScript declarations in build output
- fix(DataGrid): suppress filter icon and checkbox visibility in selection column
- Match design of data grid
- Update package versions
- chore: add GitHub Packages publishing setup and release scripts
- fix(Button): align hover colors with design-system tokens
- refactor(DataGrid): remove createFetcher — host app owns API calls
- refactor(DataGrid): normalize statusBadge → tagConfig at mapping layer
- fix(DataGrid): mark props as Readonly, suppress deprecated statusBadge usages
- fix(createFetcher): reduce cognitive complexity and remove duplicate branch
- fix: resolve remaining SonarQube accessibility warnings
- fix: resolve SonarQube code smells across all components
- Fix breadcrumb issue
- feat: add side-effect imports for Web Component auto-registration
- chore: configure as publishable npm package
- fix: put types condition first in package.json exports map
- feat(Button): add link-button variant per design-system spec
- rename package from LP.UI.Common to lp-ui-components
- Update vite config ts
- fix: ensure both module + IIFE builds output to dist/ in one command
- docs(steering): add new-component checklist to project-conventions
- feat: add code splitting + IIFE global build
- fix: resolve 4 TypeScript errors
- docs: add Web Component demo stories for Breadcrumb, Modal, SwitchField, Tag
- feat(Breadcrumb): add Breadcrumb component aligned to design-system spec
- feat(SwitchField): add SwitchField component aligned to design-system spec
- feat(Modal): add Modal/Dialog component aligned to design-system spec
- fix(steering): fix invalid frontmatter across all steering files
- docs: add Web Component demo stories for Button, InputField, SingleSelect, Tabs
- feat(Button): add Button component aligned to design-system spec
- fix(Tabs): only show focus ring on keyboard focus, not mouse click
- feat(Tabs): add Tabs component aligned to design-system spec
- fix: set explicit font-family across all components
- fix(SingleSelect): move check icon to left side of option label
- fix(SingleSelect): align styling with design-system CSS
- chore(steering): remove all antd/Ant Design references
- feat(SingleSelect): add SingleSelect component aligned to design-system spec
- feat(InputField): add InputField component aligned to design-system spec
- feat(Tag): align styling with design-system badge spec
- feat(DataGrid): align with AG Grid design-system doctrine
- chore: add .kiro steering files and AI-DLC rule details
- chore: upgrade dependencies (React 19, antd 6, AG Grid 35, TypeScript 6)
- chore: rename package from @lp/ui-controls to LP.UI.Common
- feat: initial commit - LP UI Controls component library


## [0.1.2] - 2026-06-17

### Fixed
- **DataGrid** — Replaced all Tailwind default colors with Convergence design-system tokens
  - Theme: brand primary (#005390), checkbox green (#23890b), correct grays
  - Header font weight 800, header font size 1px smaller than cell per density
  - Pagination bar: white background, correct border/text colors
  - Toolbar, overlays, floating filters all aligned to Convergence tokens
- **DataGrid** — Selection column locked to 44px, floating filter hidden in checkbox column
- **DataGrid** — Filter icon suppressed on columns with `columnFilterType: 'none'`
- **DataGrid** — Pagination bar no longer exceeds grid width (flex column layout)
- **Build** — TypeScript declarations (.d.ts) now included in published package via `vite-plugin-dts`
- **Docs** — README updated with correct scoped package name and usage examples

### Added
- `DataGrid.css` — structural CSS overrides for floating filters, selection column, focus suppression
- `.kiro/steering/storybook-standards.md` — story and documentation conventions

## [0.1.1] - 2026-06-14

### Fixed
- Package build and publish configuration

## [0.1.0] - 2026-06-12

### Initial Release

- **DataGrid** component – Fully dynamic AG Grid wrapper
  - Dynamic column definitions via `LPColDef` interface
  - `TagCellRenderer` – Colored pill badges for status columns
  - `LinkRenderer` – Clickable link cells with callback support
  - Configurable pagination (client-side and server-side)
  - Infinite scroll via AG Grid Infinite Row Model
  - Floating header filter row (text, number, date, set filters)
  - Row selection (single/multiple) with bulk action bar
  - Custom cell renderer registration via `cellRenderers` prop
  - Grid region states (loading, empty, no-results, error) with customizable overlays
  - Integrated toolbar (refresh, export, columns, density)
  - Render-time staleness gate hook
  - Convergence design-system theming via AG Grid Theming API
  - Full AG Grid options passthrough via `gridOptions`
- **Button** component – Primary, secondary, text, danger, link-button variants
- **Breadcrumb** component – Navigation breadcrumb trail
- **InputField** component – Text/numeric input with validation states
- **Modal** component – Dialog overlay (decision, functional, destructive)
- **SingleSelect** component – Dropdown with search
- **SwitchField** component – Toggle switch for settings
- **Tabs** component – Page-level section switcher
- **Tag** component – Colored pill/badge for statuses and labels
- **Web Components** — All components available as Custom Elements
- Storybook 10 integration for visual testing and docs
- Vitest unit tests
- Full TypeScript type definitions with JSDoc documentation
