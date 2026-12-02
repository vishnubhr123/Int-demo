/**
 * Styles for the floating Filters panel and its tab-strip launcher.
 *
 * Ported from the design-system `grid-floating-tool-panel` (filter-list variant) in
 * `@propar-dave/ui-core` 6.1.1 `dist/styles/leapfrog-ui.css`, token-resolved to `--lp-*` with
 * the design-system values as fallbacks. Class names map one to one:
 * `grid-floating-tool-panel*` -> `lp-datagrid-filter-panel*`. The rules that target AG Grid's
 * New Filters Tool Panel markup (`.ag-filter-card*`, `.ag-filter-panel*`) are kept verbatim so
 * they can be diffed against the design system and re-synced when AG Grid is upgraded.
 *
 * Omitted on purpose: the header Apply and the native apply-panel buttons (the panel applies
 * filters immediately, it never stages them), and the design-system compact-date rules (the
 * library date filter has its own styling).
 *
 * Carried by the portal (a `<style>` block inside it), like ROW_SIZE_PANEL_STYLES, so it is
 * styled the same inside or outside a shadow root.
 */
export const FLOATING_FILTER_PANEL_STYLES = `
.lp-datagrid-filter-panel {
  --lp-fp-primary: var(--lp-color-primary, #005390);
  --lp-fp-text: var(--lp-color-text, #31374a);
  --lp-fp-muted: var(--lp-color-text-muted, #525b75);
  --lp-fp-surface: var(--lp-color-surface, #ffffff);
  --lp-fp-subtle: var(--lp-color-background-subtle, #f8fafc);
  --lp-fp-border: var(--lp-color-border, #e3e6ed);
  --lp-fp-field-border: var(--lp-color-border-field, #cbd0dd);
  --lp-fp-hover: var(--lp-color-hover, #f3f8fc);
  --lp-fp-focus-ring: var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
  --lp-fp-radius: var(--lp-radius, 6px);
  --lp-fp-icon-inline: 16px;
  position: fixed;
  /* Reset the UA <dialog> defaults (inset, margin, padding, max-width, font) that would otherwise
     fight the fixed positioning; left/top come from the inline style. */
  inset: auto;
  margin: 0;
  padding: 0;
  max-width: none;
  font: inherit;
  z-index: 1000;
  width: min(352px, calc(100vw - 32px));
  height: min(480px, calc(100vh - 32px));
  max-height: calc(100vh - 32px);
  box-sizing: border-box;
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr);
  border: 1px solid var(--lp-color-control-off-border, #9fa6bc);
  border-radius: var(--lp-fp-radius);
  background: var(--lp-fp-surface);
  box-shadow: 4px 4px 12px rgba(0, 0, 0, 0.22);
  color: var(--lp-fp-text);
  font-family: var(--lp-font-family, 'Nunito Sans', 'Open Sans', Arial, sans-serif);
  overflow: clip;
}
.lp-datagrid-filter-panel__header {
  height: 56px;
  min-height: 56px;
  box-sizing: border-box;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  border-bottom: 1px solid var(--lp-fp-field-border);
  padding: 8px 8px 8px 16px;
  background: var(--lp-fp-surface);
  cursor: move;
  touch-action: none;
  user-select: none;
}
.lp-datagrid-filter-panel__title {
  margin: 0;
  color: var(--lp-fp-text);
  font-size: 16px;
  font-weight: 800;
  line-height: 1.2;
}
.lp-datagrid-filter-panel__close {
  width: 40px;
  min-width: 40px;
  height: 40px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: var(--lp-fp-radius);
  padding: 0;
  color: var(--lp-fp-muted);
  background: transparent;
  cursor: pointer;
  font-size: 16px;
}
.lp-datagrid-filter-panel__close:hover {
  color: var(--lp-fp-primary);
}
.lp-datagrid-filter-panel__close:focus-visible {
  color: var(--lp-fp-primary);
  outline: 0;
  box-shadow: 0 0 0 4px var(--lp-fp-focus-ring);
}
/* Filter catalogue search. */
.lp-datagrid-filter-panel__search {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 48px;
  box-sizing: border-box;
  border-bottom: 1px solid var(--lp-fp-field-border);
  padding: 0 12px;
  background: var(--lp-fp-surface);
}
.lp-datagrid-filter-panel__search:focus-within {
  box-shadow: inset 0 0 0 4px var(--lp-fp-focus-ring);
}
.lp-datagrid-filter-panel__search-icon {
  flex: 0 0 auto;
  color: var(--lp-fp-muted);
}
.lp-datagrid-filter-panel__search input {
  flex: 1 1 auto;
  min-width: 0;
  height: 100%;
  border: 0;
  outline: 0;
  padding: 0;
  background: transparent;
  color: var(--lp-fp-text);
  font: inherit;
  font-size: 14px;
}
.lp-datagrid-filter-panel__search input::-webkit-search-cancel-button {
  -webkit-appearance: none;
  appearance: none;
  display: none;
}
.lp-datagrid-filter-panel__search-clear {
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--lp-fp-primary);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.lp-datagrid-filter-panel__search-clear:focus-visible {
  outline: 0;
  box-shadow: 0 0 0 4px var(--lp-fp-focus-ring);
}
.lp-datagrid-filter-panel__search-status {
  flex: 0 0 auto;
  color: var(--lp-fp-muted);
  font-size: 12px;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.lp-datagrid-filter-panel__visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  clip-path: inset(50%);
  white-space: nowrap;
}
/* While the dialog is open the DataGrid re-parents AG Grid popups to document.body; keep them
   above the dialog (z-index 1000). !important is required: the shared DataGrid popup styles pin
   the operator list with ".ag-select-list.ag-popup-child { z-index: 30 !important }". This rule
   only exists while the dialog is mounted. AG Grid 36 wraps every body-level popup in three
   .ag-styled-root elements (theme classes), so the popup is not a direct child of body. */
body > .ag-styled-root .ag-popup > .ag-popup-child,
body > .ag-styled-root .ag-popup > .ag-select-list.ag-popup-child {
  z-index: 1001 !important;
}
/* Host for AG Grid's New Filters Tool Panel, mounted with api.openToolPanel(id, host). */
.lp-datagrid-filter-panel__host {
  min-height: 0;
  overflow: hidden;
}
.lp-datagrid-filter-panel__host,
.lp-datagrid-filter-panel__host .ag-tool-panel-wrapper,
.lp-datagrid-filter-panel__host .ag-tool-panel-content,
.lp-datagrid-filter-panel__host .ag-react-container {
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
}
.lp-datagrid-filter-panel__host .ag-filter-panel {
  height: 100%;
  min-height: 0;
}
.lp-datagrid-filter-panel__host .ag-filter-panel-container {
  min-height: 0;
  gap: 0;
  padding: 0 0 12px;
  background: var(--lp-fp-subtle);
}
.lp-datagrid-filter-panel__host .ag-filter-panel-container > *:not(:last-child) {
  margin-bottom: 0;
}
.lp-datagrid-filter-panel__host .ag-filter-card {
  position: relative;
  flex-shrink: 0;
  border: 0;
  border-top: 1px solid var(--lp-fp-border);
  border-radius: 0;
  background: var(--lp-fp-surface);
}
/* Each row owns its top divider so expansion recolours one existing edge. */
.lp-datagrid-filter-panel__host .ag-filter-card:has(.ag-filter-card-expand[aria-expanded="true"]) {
  border-top-color: var(--lp-fp-primary);
}
.lp-datagrid-filter-panel__host .ag-filter-card:last-child {
  border-bottom: 1px solid var(--lp-fp-border);
}
.lp-datagrid-filter-panel__host .ag-filter-card-header {
  height: 40px;
  padding: 0 12px;
}
.lp-datagrid-filter-panel__host .ag-filter-card-heading {
  padding: 0;
}
.lp-datagrid-filter-panel__host .ag-filter-card-expand {
  min-height: 40px;
}
.lp-datagrid-filter-panel__host .ag-filter-card-body {
  box-sizing: border-box;
  padding: 8px 12px 12px;
  /* Same pale blue-grey as the column filter popup (.ag-filter-menu), so a filter looks the same
     whether it is opened from the column header or from this dialog. */
  background: #eef2f7;
}
.lp-datagrid-filter-panel__host .ag-filter-card-body .ag-filter-body-wrapper {
  padding: 0;
  overflow: visible;
}
.lp-datagrid-filter-panel__host .ag-simple-filter-body-wrapper {
  gap: 12px;
}
.lp-datagrid-filter-panel__host .ag-mini-filter {
  margin: 0 0 8px;
}
/* A filter's own footer that only offers Clear / Reset (no Apply) is redundant here: the row's X
   already clears that filter, and the footer's top border drew a line under the filter body. The
   design-system panel shows no per-filter footer. Footers that carry Apply (set filters with
   Apply / Reset) stay, because without them the filter could not be applied. */
.lp-datagrid-filter-panel__host .ag-filter-card .ag-filter-apply-panel:not(:has(.ag-filter-apply-panel-apply-button)) {
  display: none;
}
/* Date filter (lp-compact-date), ported from the design-system floating panel rules
   (.grid-floating-tool-panel__host .ag-filter-card ... .ag-runtime-compact-date). The tinted row
   body supplies the outer inset; the operator and the Start / End fields sit together on one
   white rounded card. The operator is full width at the top, and the three fields fill the
   row. (The split Day segment and the select chevron come from the shared DataGrid styles.) */
.lp-datagrid-filter-panel__host .ag-filter-card .ag-filter:has(.lp-compact-date),
.lp-datagrid-filter-panel__host .ag-filter-card .ag-filter-wrapper:has(.lp-compact-date),
.lp-datagrid-filter-panel__host .ag-filter-card .ag-filter-body-wrapper:has(.lp-compact-date) {
  width: 100% !important;
  min-width: 0;
}
.lp-datagrid-filter-panel__host .ag-filter-card .ag-simple-filter-body-wrapper:has(.lp-compact-date) {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0;
  padding: 12px;
  border-radius: var(--lp-fp-radius);
  background: var(--lp-fp-surface);
}
.lp-datagrid-filter-panel__host .ag-filter-card .ag-filter:has(.lp-compact-date) .ag-filter-select {
  position: static;
  width: 100%;
  min-width: 0;
  height: 40px;
  margin: 0;
}
.lp-datagrid-filter-panel__host .ag-filter-card .ag-filter:has(.lp-compact-date) .ag-filter-select::after {
  content: none;
}
.lp-datagrid-filter-panel__host .ag-filter-card .ag-filter:has(.lp-compact-date) .ag-filter-select .ag-picker-field-wrapper {
  width: 100%;
  height: 100%;
  padding: 0 10px;
}
.lp-datagrid-filter-panel__host .ag-filter-card .ag-filter-date-from:has(.lp-compact-date),
.lp-datagrid-filter-panel__host .ag-filter-card .ag-filter-date-to:has(.lp-compact-date) {
  margin-inline: 0;
  padding: 0;
}
.lp-datagrid-filter-panel__host .ag-filter-card .ag-filter-date-to:has(.lp-compact-date) {
  margin-top: 12px;
}
.lp-datagrid-filter-panel__host .ag-filter-card .lp-compact-date {
  grid-template-columns: minmax(0, 1.4fr) minmax(72px, 1fr) minmax(64px, 0.9fr);
  width: 100%;
  padding: 0;
}
.lp-datagrid-filter-panel__host .ag-set-filter {
  background: var(--lp-fp-surface);
  border-radius: var(--lp-fp-radius);
  padding: 8px;
}
.lp-datagrid-filter-panel__host .ag-set-filter-list {
  height: auto;
}
.lp-datagrid-filter-panel__host .ag-set-filter-list .ag-virtual-list-viewport {
  height: auto;
  min-height: 0;
  max-height: calc(var(--ag-list-item-height) * 6);
}
.lp-datagrid-filter-panel__host .ag-filter-no-matches {
  height: auto;
  padding: 8px 0;
}
.lp-datagrid-filter-panel__host .ag-set-filter-item {
  padding-inline: 0;
}
.lp-datagrid-filter-panel__host .ag-filter-card-expand[aria-expanded="true"] .ag-filter-card-title {
  color: var(--lp-fp-primary);
}
.lp-datagrid-filter-panel__host .ag-filter-card:has(.ag-filter-card-summary) .ag-filter-card-title {
  max-width: 40%;
}
.lp-datagrid-filter-panel__host .ag-filter-card[data-lp-filter-active="true"]:has(.ag-filter-card-summary) .ag-filter-card-title {
  max-width: calc(40% - 12px);
}
.lp-datagrid-filter-panel__host .ag-filter-card-summary {
  position: absolute;
  top: 0;
  left: 43%;
  right: 36px;
  margin: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  line-height: 40px;
  pointer-events: none;
}
.lp-datagrid-filter-panel__host .ag-filter-card[data-lp-row-clear="true"] .ag-filter-card-summary {
  right: 68px;
}
.lp-datagrid-filter-panel__host .ag-filter-card[data-lp-row-clear="true"] .ag-filter-card-expand-icon {
  min-width: 52px;
}
/* The catalogue is fixed: no per-row delete and no "Add filter" row. */
.lp-datagrid-filter-panel__host .ag-filter-card-delete,
.lp-datagrid-filter-panel__host .ag-filter-card-add,
.lp-datagrid-filter-panel__host [data-lp-filter-match="false"] {
  display: none;
}
/* Global native buttons are never configured; hide the region if AG Grid renders it. */
.lp-datagrid-filter-panel__host .ag-filter-panel-buttons {
  display: none;
}
/* Applied-filter marker, distinct from the expanded blue title. */
.lp-datagrid-filter-panel__active-filter {
  flex: 0 0 6px;
  width: 6px;
  height: 6px;
  margin-inline-end: 6px;
  overflow: hidden;
  font-size: 0;
  border-radius: 50%;
  background: var(--lp-fp-primary);
}
.lp-datagrid-filter-panel__active-filter[hidden] {
  display: none;
}
.lp-datagrid-filter-panel__row-clear {
  position: absolute;
  top: 0;
  right: 32px;
  z-index: 1;
  width: 32px;
  height: 40px;
}
.lp-datagrid-filter-panel__row-clear[hidden] {
  display: none;
}
.lp-datagrid-filter-panel__row-clear > button {
  width: 32px;
  height: 40px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--lp-fp-primary);
  cursor: pointer;
}
.lp-datagrid-filter-panel__row-clear > button:focus-visible {
  outline: 0;
  box-shadow: inset 0 0 0 3px var(--lp-fp-focus-ring);
}
`;

/** Styles for the tab-strip launcher only (kept separate so the launcher does not inject the dialog CSS). */
export const FILTER_PANEL_LAUNCHER_STYLES = `
/* Launcher beside the active tab (design-system page-tab-filter-trigger). */
.lp-datagrid-filter-launcher {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
.lp-datagrid-filter-launcher__button {
  width: 32px;
  height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: var(--lp-radius, 6px);
  padding: 0;
  background: transparent;
  color: var(--lp-color-primary, #005390);
  cursor: pointer;
  font-size: 16px;
}
.lp-datagrid-filter-launcher__button:hover {
  background: var(--lp-color-hover, #f3f8fc);
}
.lp-datagrid-filter-launcher__button:focus-visible {
  outline: 0;
  box-shadow: 0 0 0 4px var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
}
`;
