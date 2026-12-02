import { DATA_GRID_SCRUBBER_STYLES } from './horizontalScrubber/horizontalScrubber.styles';

/**
 * DataGrid styles — Convergence design-system alignment overrides.
 *
 * Delivered as an injected <style> string (not a .css import) so the
 * styles work in BOTH light DOM (React) and Shadow DOM (web component).
 *
 * Uses CSS custom properties from tokens.css where possible:
 * - var(--lp-color-border, #e3e6ed)
 * - var(--lp-color-text, #31374a)
 * - var(--lp-color-text-muted, #525b75)
 * - var(--lp-color-primary, #005390)
 * - var(--lp-color-primary-highlight, #d8eaf6)
 * - var(--lp-color-surface, #ffffff)
 * - var(--lp-color-subtle, #f8fafc)
 * - var(--lp-color-border-field, #cbd0dd)
 * - var(--lp-color-border-input, #9fa6bc)
 * - var(--lp-color-hover, #f3f8fc)
 * - var(--lp-radius, 6px)
 * - var(--lp-control-height-md, 40px)
 * - var(--lp-focus-ring-width, 4px) / var(--lp-focus-ring-color, rgba(0, 83, 144, 0.24))
 * - var(--lp-font-family, 'Nunito Sans', 'Open Sans', Arial, sans-serif)
 *
 * Pagination footer copy (set by the `paginationLabels` prop):
 * - var(--lp-datagrid-pagination-range-prefix, "Showing ")
 * - var(--lp-datagrid-pagination-page-divider, " / ")
 *
 * Pagination footer geometry with no shared LP token (component-scoped, overridable):
 * - var(--lp-datagrid-pagination-radius, 8px) — the design-system pager corner radius
 * - var(--lp-datagrid-pagination-focus-shadow, 0 0 0 3px <primary at 50%>) — AG Grid's focus
 *   shadow as the design system renders it
 *
 * Horizontal scrubber (component-scoped, overridable on the grid or any ancestor; @since 0.2.18;
 * see horizontalScrubber/horizontalScrubber.styles.ts, the first section below):
 * - var(--lp-datagrid-scrubber-pinned-bottom-offset) — unset; replaces the measured
 *   pinned-bottom clearance
 * - var(--lp-datagrid-scrubber-row-clearance, 56px) — end-of-list safe area
 * - var(--lp-datagrid-scrubber-radius, 8px) — pill corner radius
 * - var(--lp-datagrid-scrubber-shadow, 0 4px 12px rgba(49, 55, 74, 0.22)) — pill shadow
 * - var(--lp-datagrid-scrubber-gap, 2px) — gap between the pill and the native scrollbar
 *
 * @since 0.5.0
 */
export const DATA_GRID_STYLES = `${DATA_GRID_SCRUBBER_STYLES}
/* ─── Floating Filter Row ─────────────────────────────────────────────── */

.lp-datagrid-container .ag-floating-filter {
  padding: 0 !important;
  border-color: var(--lp-color-border, #e3e6ed) !important;
}

/* Active filter cell: a 2px inset primary glow on the whole cell (top, bottom
   and sides read as one crisp box). The input's own borders go transparent on
   focus (rule below) so this row glow is the only focus affordance, matching
   the demo. */
.lp-datagrid-container .ag-floating-filter:focus-within {
  z-index: 2;
  box-shadow: inset 0 0 0 2px var(--lp-color-primary, #005390);
}

/* Hide AG Grid's filter-active indicator (the funnel that appears next to the
   column name once a filter is applied) in the header LABEL row only. The
   floating-filter row below already conveys filter state, so this indicator is
   a duplicate. Mirrors the demo rule .ag-header-row-column .ag-filter-icon
   { display: none }. Scoped to the header label row so the floating-filter
   row (.ag-header-row-column-filter) controls are untouched. Both the legacy
   .ag-filter-icon and the v36 .ag-icon-filter glyph are covered. */
.lp-datagrid-container .ag-header-row-column .ag-filter-icon,
.lp-datagrid-container .ag-header-row-column .ag-header-cell-label .ag-icon-filter {
  display: none !important;
}

/* Hide the magnifying glass prefix icon in floating filter row inputs only (not in popover filter) */
.lp-datagrid-container .ag-floating-filter .ag-input-field-icon {
  display: none !important;
}

.lp-datagrid-container .ag-floating-filter .ag-wrapper::before {
  display: none !important;
}

.lp-datagrid-container .ag-floating-filter .ag-text-field-input-wrapper::before {
  display: none !important;
}

.lp-datagrid-container .ag-floating-filter .ag-floating-filter-body,
.lp-datagrid-container .ag-floating-filter .ag-floating-filter-input,
.lp-datagrid-container .ag-floating-filter .ag-labeled,
.lp-datagrid-container .ag-floating-filter .ag-label,
.lp-datagrid-container .ag-floating-filter .ag-text-field,
.lp-datagrid-container .ag-floating-filter .ag-input-wrapper {
  width: 100% !important;
  height: 100% !important;
  min-width: 0;
  margin: 0 !important;
}

.lp-datagrid-container .ag-floating-filter input {
  width: 100% !important;
  height: 100% !important;
  margin: 0 !important;
  border: 0 !important;
  border-top: 1px solid var(--lp-color-border, #e3e6ed) !important;
  border-right: 1px solid var(--lp-color-border, #e3e6ed) !important;
  border-radius: 0 !important;
  outline: 0 !important;
  padding: 4px 32px 4px 10px !important;
  color: var(--lp-color-text, #31374a) !important;
  background: var(--lp-color-surface, #ffffff) !important;
  box-shadow: none !important;
  font-size: 13px !important;
  font-weight: 400;
  line-height: 1.2;
}

.lp-datagrid-container .ag-floating-filter input::placeholder {
  color: var(--lp-color-text-muted, #525b75);
  opacity: 1;
}

.lp-datagrid-container .ag-floating-filter input:focus {
  /* The cell's :focus-within glow is the focus indicator; the input's own
     top/right borders go transparent so they do not double up with it. */
  border-top-color: transparent !important;
  border-right-color: transparent !important;
  outline: 0 !important;
  background: rgba(0, 83, 144, 0.03) !important;
  box-shadow: none !important;
}

.lp-datagrid-container .ag-floating-filter-button {
  position: absolute !important;
  top: 50%;
  right: 8px;
  width: 20px !important;
  height: 20px !important;
  margin: 0 !important;
  transform: translateY(-50%);
}

.lp-datagrid-container .ag-floating-filter-button button {
  color: var(--lp-color-text-muted, #525b75) !important;
}

/* Floating-filter clear control (design-system parity). Injected by
   setupFloatingFilterClear(); shares the funnel's slot at the right of the
   cell and replaces it while the input has a value. Ported from the DS
   .ag-runtime-filter-clear rules. */
.lp-datagrid-container .lp-datagrid-filter-clear {
  position: absolute;
  top: 50%;
  right: 8px;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: var(--lp-radius, 6px);
  color: var(--lp-color-primary, #005390);
  background: var(--lp-color-primary-highlight, #e6eef4);
  cursor: pointer;
  transform: translateY(-50%);
}

.lp-datagrid-container .lp-datagrid-filter-clear[hidden] {
  display: none;
}

.lp-datagrid-container .lp-datagrid-filter-clear:hover {
  background: var(--lp-color-hover, #d9e5ef);
}

/* Font Awesome xmark glyph, same icon font as the other DataGrid glyphs. */
.lp-datagrid-container .lp-datagrid-filter-clear__icon::before {
  content: '\\f00d';
  font-family: var(--lp-font-family-icon, 'Font Awesome 7 Pro');
  font-size: 13px;
  font-style: normal;
  font-weight: var(--lp-font-weight-icon, 900);
  line-height: 1;
}

/* ─── Category (Set Filter) Floating Control ──────────────────────────── */
/* A summary button that replaces the text input for bounded-value columns and
   opens the native Set Filter popup. Rendered by CategoryFloatingFilter.tsx.
   Ported from the design-system .ag-runtime-category-filter rules; shares the
   same top/right border treatment as the text floating-filter input so the two
   control types sit flush in the same header row. */
.lp-datagrid-container .ag-runtime-category-filter {
  position: relative;
  display: flex;
  width: 100%;
  height: 100%;
  min-width: 0;
  align-items: center;
  margin: 0;
  border: 0;
  border-top: 1px solid var(--lp-color-border, #e3e6ed);
  border-right: 1px solid var(--lp-color-border, #e3e6ed);
  border-radius: 0;
  padding: 4px 32px 4px 10px;
  color: var(--lp-color-text, #31374a);
  background: var(--lp-color-surface, #ffffff);
  font-size: 13px;
  font-weight: 400;
  line-height: 1.2;
  cursor: pointer;
}

.lp-datagrid-container .ag-runtime-category-filter:hover {
  background: var(--lp-color-hover, #f3f8fc);
}

.lp-datagrid-container .ag-runtime-category-filter:focus-visible {
  outline: 0;
  box-shadow: inset 0 0 0 2px var(--lp-color-primary, #005390);
}

.lp-datagrid-container .ag-runtime-category-filter-value {
  min-width: 0;
  flex: 1 1 auto;
  overflow: hidden;
  padding: 0;
  font-size: 13px;
  font-weight: 400;
  line-height: 1.2;
  text-align: left;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.lp-datagrid-container .ag-runtime-category-filter-icon {
  position: absolute;
  top: 50%;
  right: 7px;
  display: inline-flex;
  width: 20px;
  min-width: 20px;
  height: 20px;
  align-items: center;
  justify-content: center;
  color: var(--lp-color-text-muted, #525b75);
  background: transparent;
  font-size: 13px;
  transform: translateY(-50%);
}

/* Active: the icon becomes a primary pill with a small corner dot, matching
   the demo's applied-filter affordance. */
.lp-datagrid-container .ag-runtime-category-filter-icon.ag-filter-active {
  border-radius: var(--lp-radius, 6px);
  color: var(--lp-color-primary, #005390);
  background: var(--lp-color-primary-highlight, #d8eaf6);
}

.lp-datagrid-container .ag-runtime-category-filter-icon.ag-filter-active::after {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 5px;
  height: 5px;
  border: 1px solid var(--lp-color-primary-highlight, #d8eaf6);
  border-radius: 50%;
  background: var(--lp-color-primary, #005390);
  content: '';
}

/* ─── Numeric Floating Filter Right Alignment ─────────────────────────── */

.lp-datagrid-container .ag-right-aligned-header + .ag-floating-filter input {
  text-align: right;
  padding-right: 32px !important;
  padding-left: 10px !important;
}

/* ─── Selection Column ────────────────────────────────────────────────── */

.lp-datagrid-container .ag-selection-checkbox,
.lp-datagrid-container .ag-header-select-all {
  display: inline-flex !important;
  width: 44px !important;
  justify-content: center;
  align-items: center;
}

.lp-datagrid-container [col-id='ag-Grid-SelectionColumn'].ag-floating-filter .ag-floating-filter-body {
  display: none !important;
}

/* ─── Cell Focus Suppression ──────────────────────────────────────────── */

.lp-datagrid-container .ag-cell:focus,
.lp-datagrid-container .ag-cell:focus-visible,
.lp-datagrid-container .ag-cell.ag-cell-focus,
.lp-datagrid-container .ag-cell.ag-cell-focus:not(.ag-cell-range-selected),
.lp-datagrid-container .ag-cell.ag-cell-focus:not(.ag-cell-range-selected):focus-within {
  border-color: var(--lp-color-border, #e3e6ed) !important;
  outline: 0 !important;
  box-shadow: none !important;
}

/* ─── Row borders ─────────────────────────────────────────────────────── */

.lp-datagrid-container .ag-row {
  border-bottom-color: var(--lp-color-border, #e3e6ed) !important;
}

/* ─── Numeric cells ───────────────────────────────────────────────────── */

.lp-datagrid-container .ag-right-aligned-header .ag-header-cell-label {
  justify-content: flex-end;
}

/* ─── Density-specific floating filter font sizes ─────────────────────── */

.lp-datagrid-container[data-density='comfortable'] .ag-floating-filter input {
  font-size: 14px !important;
}

.lp-datagrid-container[data-density='standard'] .ag-floating-filter input {
  font-size: 13px !important;
}

.lp-datagrid-container[data-density='compact'] .ag-floating-filter input {
  font-size: 12px !important;
}

.lp-datagrid-container[data-density='ultra-compact'] .ag-floating-filter input {
  font-size: 11px !important;
}

/* ─── Cell content full-width (enables centering in custom renderers) ─── */

.lp-datagrid-container .ag-cell {
  display: flex !important;
  align-items: center;
}

.lp-datagrid-container .ag-cell-wrapper {
  width: 100%;
}

.lp-datagrid-container .ag-cell-value {
  width: 100%;
}
/* ─── Link column (type: 'link') ─────────────────────────────────────── */
.lp-datagrid-container .lp-datagrid-link,
.lp-datagrid-container .lp-datagrid-link-text {
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: top;
}
.lp-datagrid-container .lp-datagrid-link {
  color: var(--lp-color-primary, #005390);
  font: inherit;
  font-weight: 700;
  text-decoration: none;
  cursor: pointer;
  border-radius: 2px;
}
.lp-datagrid-container .lp-datagrid-link--button {
  background: none;
  border: 0;
  padding: 0;
  margin: 0;
  text-align: inherit;
}
.lp-datagrid-container .lp-datagrid-link:hover {
  text-decoration: underline;
}
.lp-datagrid-container .lp-datagrid-link:focus-visible,
.lp-datagrid-container .ag-cell-focus .lp-datagrid-link {
  text-decoration: underline;
}
.lp-datagrid-container .lp-datagrid-link:focus-visible {
  outline: 2px solid var(--lp-focus-ring-color, var(--lp-color-input-focus-ring, #005390));
  outline-offset: 1px;
}
.lp-datagrid-container .lp-datagrid-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

/* ─── Integrated Charts ───────────────────────────────────────────────── */

/* Grids with cell range selection (charts or selection aggregation) are navigated cell by cell
   (Shift+arrows), so the focused cell must be visible for keyboard users (NFR-05). Overrides the
   focus suppression above. */
.lp-datagrid-container[data-cell-selection='on'] .ag-cell.ag-cell-focus:focus-visible,
.lp-datagrid-container[data-cell-selection='on'] .ag-cell.ag-cell-focus:not(.ag-cell-range-selected):focus-visible {
  outline: 2px solid var(--lp-color-primary, #005390) !important;
  outline-offset: -2px;
}

/* ─── Empty States (grid-region-state: no-data / no-results) ─────────── */
/* Rendered as AG Grid's no-rows / no-matching-rows overlay. Values match the computed
   output of the design-system runtime AG Grid region: review.css ".ag-runtime-grid-overlay*"
   and ".ag-doctrine-card h3/p" (title/body type), leapfrog-ui.css ".empty-state-*",
   ".empty-state-panel.compact" (min-height), ".fa-icon" (1.25em icon box) and ".text-button"
   (13px action label).
   Floating filters stay visible: the panel starts below the full header (DS contract).
   Clear Filters stays clickable: only the action re-enables pointer events. */
/* AG Grid React mounts the overlay in an .ag-react-container; size it to the overlay so the
   panel fills the grid body. Scoped with :has() so consumer overlays keep AG Grid's layout. */
.lp-datagrid-container .ag-overlay-wrapper:has(> .ag-react-container > .lp-datagrid-empty-state) {
  align-items: stretch;
  justify-content: stretch;
}
.lp-datagrid-container .ag-overlay-wrapper > .ag-react-container:has(> .lp-datagrid-empty-state) {
  width: 100%;
  height: 100%;
}
/* --lp-datagrid-empty-state-header-offset is set by the component when AG Grid's overlay
   padding is shorter than the rendered header (floating-filter row laid out after the
   overlay appeared), so the panel never paints over the filters. */
.lp-datagrid-container .lp-datagrid-empty-state {
  box-sizing: border-box;
  width: 100%;
  height: calc(100% - var(--lp-datagrid-empty-state-header-offset, 0px));
  margin-top: var(--lp-datagrid-empty-state-header-offset, 0px);
  display: grid;
  place-items: center;
  padding: 12px;
  background: var(--lp-color-surface, #ffffff);
  font-family: var(--lp-font-family, 'Nunito Sans', 'Open Sans', Arial, sans-serif);
}
.lp-datagrid-container .lp-datagrid-empty-state__panel {
  box-sizing: border-box;
  /* DS .empty-state-panel sets no width: with place-items:center it sizes to its
     content (capped at 420px by __content), a centered card, not a full-bleed band.
     max-width keeps it from exceeding the grid body on very narrow grids. */
  max-width: 100%;
  min-height: 120px;
  display: grid;
  place-items: center;
  padding: 20px;
  border: 1px solid var(--lp-color-border, #e3e6ed);
  border-radius: var(--lp-radius, 6px);
  background: var(--lp-color-surface, #ffffff);
  text-align: center;
}
.lp-datagrid-container .lp-datagrid-empty-state__content {
  box-sizing: border-box;
  display: grid;
  justify-items: center;
  align-content: center;
  gap: 10px;
  max-width: 420px;
}
.lp-datagrid-container .lp-datagrid-empty-state__icon {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--lp-color-primary, #005390);
  font-size: 32px;
  line-height: 1;
}
.lp-datagrid-container .lp-datagrid-empty-state__icon .lp-icon {
  box-sizing: border-box;
  width: 1em;
}
.lp-datagrid-container .lp-datagrid-empty-state__title {
  box-sizing: border-box;
  margin: 0;
  color: var(--lp-color-text, #31374a);
  font-size: 16px;
  font-weight: 700;
  line-height: 1.2;
}
.lp-datagrid-container .lp-datagrid-empty-state__body {
  box-sizing: border-box;
  margin: 0;
  color: var(--lp-color-text-muted, #525b75);
  font-size: 13px;
  font-weight: 400;
  line-height: 1.49;
}
/* AG Grid sets pointer-events: none on .ag-overlay; only the action re-enables it.
   Button sets --lp-btn-font-size inline, so the 13px label is set on font-size directly. */
.lp-datagrid-container .lp-datagrid-empty-state__action {
  font-size: 13px;
  line-height: 1.2;
  pointer-events: auto;
}
/* DS ".text-button:focus-visible" uses outline: 0; the 4px focus ring box-shadow stays. */
.lp-datagrid-container .lp-datagrid-empty-state__action:focus-visible {
  outline-width: 0;
}

/* Error state (grid-region-state error): a container sibling (AG Grid has no error overlay),
   so it is absolutely positioned over the grid body below the header/filter row. It stays on the
   standard white surface with a red icon, red title and red border — the panel is NOT filled red
   (DS ai_rules.do). pointer-events:none lets header/filter interaction through; only the retry
   action re-enables pointer events (via .lp-datagrid-empty-state__action above). */
.lp-datagrid-container .lp-datagrid-empty-state--error {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
}
.lp-datagrid-container .lp-datagrid-empty-state--error .lp-datagrid-empty-state__panel {
  background: var(--lp-color-surface, #ffffff);
  border: 1px solid var(--lp-color-danger, #b42318);
}
.lp-datagrid-container .lp-datagrid-empty-state--error .lp-datagrid-empty-state__icon {
  color: var(--lp-color-danger, #b42318);
}
.lp-datagrid-container .lp-datagrid-empty-state--error .lp-datagrid-empty-state__title {
  color: var(--lp-color-danger, #b42318);
}

/* ─── Pagination Footer (design-system alignment) ─────────────────────── */
/* AG Grid's NATIVE pagination panel, restyled the way the design system does it
   (design-system/src/ui/leapfrog-ui.css ~8292-8437, ".ag-runtime-shell .ag-paging-*";
   layout per design-system/patterns/pagination.md): a white full-width band with a top
   divider, the result range at inline start, then "Rows per page:", the size selector, the
   page buttons and a "current / total" indicator at inline end. AG Grid keeps owning paging
   state, keyboard handling and the rows-per-page popup.

   The DS targets AG Grid 35.3.1; AG Grid 36 markup differs, so:
   - the flex container is .ag-paging-panel-content (new in 36), not .ag-paging-panel;
   - .ag-paging-row-summary-panel::before is AG Grid's hidden width reservation, so the
     "Showing" prefix goes on .ag-paging-row-summary-content::before instead;
   - the current page is an editable <input type=number> (page jump), styled to read like
     the DS static indicator; a consumer opting into the static span gets the same look;
   - the narrow-width rule is a container query on the panel (the DS review narrows the GRID,
     not the viewport).
   The DS pads the footer to its page gutter (--lf-page-padding, 20px; 16px when narrow) so it
   lines up with the page header and listing bands. This library has no spacing token for it;
   its PageHeader band uses the same literal 20px, so the footer does too.
   Values were checked against a live render of the DS (AG Grid 35.3.1) side by side: the
   selector, buttons and indicator use the DS pager's 8px corners (--lp-datagrid-pagination-radius;
   the shared --lp-radius stays 6px) and its focus treatment — AG Grid's 3px focus shadow on the
   selector, plus a 2px primary outline on the page buttons.
   Never set display on .ag-paging-panel: AG Grid hides it with .ag-hidden for
   pagination: false / suppressPaginationPanel. */

.lp-datagrid-container .ag-paging-panel {
  box-sizing: border-box;
  flex-shrink: 0;
  min-height: 61px;
  height: auto;
  border-top: 1px solid var(--lp-color-border, #e3e6ed);
  background: var(--lp-color-surface, #ffffff);
  color: var(--lp-color-text-muted, #525b75);
  font-family: var(--lp-font-family, 'Nunito Sans', 'Open Sans', Arial, sans-serif);
  font-size: 13px;
  font-weight: 400;
  container: lp-datagrid-paging / inline-size;
}

.lp-datagrid-container .ag-paging-panel-content {
  box-sizing: border-box;
  flex: 1 1 auto;
  width: 100%;
  min-width: 0;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 12px;
  row-gap: 8px;
  padding: 10px 20px;
}

.lp-datagrid-container .ag-paging-row-summary-panel {
  flex-shrink: 0;
  margin: 0;
  margin-inline-end: auto;
  white-space: nowrap;
  font-weight: 400;
}

.lp-datagrid-container .ag-paging-row-summary-content {
  justify-self: start;
}

.lp-datagrid-container .ag-paging-row-summary-content::before {
  content: var(--lp-datagrid-pagination-range-prefix, 'Showing ');
}

.lp-datagrid-container .ag-paging-row-summary-panel-number {
  font-weight: 400;
}

.lp-datagrid-container .ag-paging-page-size,
.lp-datagrid-container .ag-paging-page-summary-panel {
  margin: 0;
  flex-shrink: 0;
}

.lp-datagrid-container .ag-paging-page-size .ag-label {
  margin: 0;
  margin-inline-end: 8px;
  color: var(--lp-color-text-muted, #525b75);
  font-size: 13px;
  font-weight: 400;
  white-space: nowrap;
}

/* Field border = the DS picker border (theme pickerButtonBorder: --lf-input-border,
   design-system/src/ui/grid/leapfrog-ag-grid.tsx:93), the same token as this library's
   SingleSelect trigger. The value and the solid caret (AG Grid's small-down icon, same glyph
   in both) are muted like the rest of the footer, as in the DS. Focus = AG Grid's focus shadow
   as the DS renders it (3px, primary at 50%) with a primary border. */
.lp-datagrid-container .ag-paging-page-size .ag-picker-field-wrapper {
  box-sizing: border-box;
  min-width: 64px;
  height: var(--lp-control-height-md, 40px);
  min-height: var(--lp-control-height-md, 40px);
  padding-inline: 12px;
  border: 1px solid var(--lp-color-border-input, #9fa6bc);
  border-radius: var(--lp-datagrid-pagination-radius, 8px);
  background: var(--lp-color-surface, #ffffff);
  color: var(--lp-color-text-muted, #525b75);
  box-shadow: none;
}

.lp-datagrid-container .ag-paging-page-size .ag-picker-field-wrapper.ag-picker-expanded {
  border-color: var(--lp-color-primary, #005390);
}

.lp-datagrid-container .ag-paging-page-size .ag-picker-field-wrapper:focus-visible {
  outline: 0;
  border-color: var(--lp-color-primary, #005390);
  box-shadow: var(
    --lp-datagrid-pagination-focus-shadow,
    0 0 0 3px color-mix(in srgb, var(--lp-color-primary, #005390) 50%, transparent)
  );
}

.lp-datagrid-container .ag-paging-page-summary-panel {
  gap: 4px;
}

/* Chevrons are AG Grid's icons; they draw in currentColor, so primary-blue follows color. */
.lp-datagrid-container .ag-paging-button {
  box-sizing: border-box;
  width: var(--lp-control-height-md, 40px);
  height: var(--lp-control-height-md, 40px);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--lp-color-border, #e3e6ed);
  border-radius: var(--lp-datagrid-pagination-radius, 8px);
  background: var(--lp-color-surface, #ffffff);
  color: var(--lp-color-primary, #005390);
}

.lp-datagrid-container .ag-paging-button.ag-disabled {
  color: var(--lp-color-text-muted, #525b75);
  background: var(--lp-color-subtle, #f8fafc);
  opacity: 0.5;
}

/* DS: a 2px primary outline 2px out, over AG Grid's own focus shadow. */
.lp-datagrid-container .ag-paging-button:focus-visible {
  outline: 2px solid var(--lp-color-primary, #005390);
  outline-offset: 2px;
  box-shadow: var(
    --lp-datagrid-pagination-focus-shadow,
    0 0 0 3px color-mix(in srgb, var(--lp-color-primary, #005390) 50%, transparent)
  );
}

/* "current / total": current page primary blue, divider and total muted. The DS sets 700 on
   the indicator, but AG Grid's .ag-paging-number weight (500) applies to both numbers, so the
   DS renders 500 / 400 / 500; the 4px gap separates the current page from "/ total". */
.lp-datagrid-container .ag-paging-description {
  position: relative;
  box-sizing: border-box;
  min-width: 54px;
  height: var(--lp-control-height-md, 40px);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  border: 1px solid var(--lp-color-primary, #005390);
  border-radius: var(--lp-datagrid-pagination-radius, 8px);
  padding-inline: 10px;
  color: var(--lp-color-primary, #005390);
  line-height: 1.2;
  font-weight: 700;
  white-space: nowrap;
}

/* The page-jump input (AG Grid 36; the DS's AG Grid 35 shows static text) gets the page-button
   focus treatment, so the indicator box reads as one more focusable pager control. */
.lp-datagrid-container .ag-paging-description:focus-within {
  outline: 2px solid var(--lp-color-primary, #005390);
  outline-offset: 2px;
  box-shadow: var(
    --lp-datagrid-pagination-focus-shadow,
    0 0 0 3px color-mix(in srgb, var(--lp-color-primary, #005390) 50%, transparent)
  );
}

/* Visually condense "Page 1 of 3" to "1 / 3"; the words stay for screen readers. */
.lp-datagrid-container .ag-paging-description [id$='-start-page'],
.lp-datagrid-container .ag-paging-description [id$='-of-page'] {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

/* Pinned to AG Grid's own page-number weight, which is what the DS renders for both numbers. */
.lp-datagrid-container .ag-paging-description .ag-paging-number {
  font-weight: 500;
}

.lp-datagrid-container .ag-paging-description [data-ref='lbTotal'] {
  color: var(--lp-color-text-muted, #525b75);
}

/* Leading white space collapses at the start of the flex item, as in the DS: "1", the 4px gap,
   then "/ 2". */
.lp-datagrid-container .ag-paging-description [data-ref='lbTotal']::before {
  content: var(--lp-datagrid-pagination-page-divider, ' / ');
  font-weight: 400;
}

/* The divider is decorative: screen readers already hear "Page 1 of 3". */
@supports (content: 'x' / '') {
  .lp-datagrid-container .ag-paging-description [data-ref='lbTotal']::before {
    content: var(--lp-datagrid-pagination-page-divider, ' / ') / '';
  }
}

/* The page-jump input reads as plain indicator text until focused (the indicator then shows
   the focus ring). AG Grid already hides the number spinner. */
.lp-datagrid-container .ag-paging-description [data-ref='lbCurrentInput'] .ag-input-wrapper,
.lp-datagrid-container .ag-paging-description [data-ref='lbCurrentInput'] .ag-input-field-input {
  height: auto;
  min-height: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  outline: 0;
  color: inherit;
  font: inherit;
  text-align: center;
}

/* Shrink the input to its digits where supported (AG Grid sets a fixed inline ch width). */
@supports (field-sizing: content) {
  .lp-datagrid-container .ag-paging-description [data-ref='lbCurrentInput'] .ag-input-field-input {
    field-sizing: content;
    width: auto !important;
    min-width: 1ch;
  }
}

/* Zero rows: AG Grid 36 renders the current page as 1 ("1 / 0"). DataGrid marks the panel
   (syncPaginationEmptyState) and the indicator shows "0 / 0"; screen readers hear "0 of 0".
   Navigation is already disabled by AG Grid. */
.lp-datagrid-container .ag-paging-panel[data-lp-pagination-empty='true'] .ag-paging-description [data-ref='lbCurrentInput'],
.lp-datagrid-container .ag-paging-panel[data-lp-pagination-empty='true'] .ag-paging-description [data-ref='lbCurrentStatic'],
.lp-datagrid-container .ag-paging-panel[data-lp-pagination-empty='true'] .ag-paging-description [id$='-start-page'] {
  display: none;
}

.lp-datagrid-container .ag-paging-panel[data-lp-pagination-empty='true'] .ag-paging-description::before {
  content: '0';
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

/* Narrow grids: the range takes its own line and the controls wrap at inline end, so the count
   is never hidden and nothing overflows (DS @media (max-width: 560px)). */
@container lp-datagrid-paging (max-width: 560px) {
  .lp-datagrid-container .ag-paging-panel-content {
    padding-inline: 16px;
  }

  .lp-datagrid-container .ag-paging-row-summary-panel {
    flex-basis: 100%;
    margin-inline-end: 0;
  }

  .lp-datagrid-container .ag-paging-page-size {
    margin-inline-start: auto;
  }
}

/* ─── Set Filter Popup (design-system alignment) ──────────────────────── */
/* AG Grid renders filter popups in a portal OUTSIDE .lp-datagrid-container,
   so these rules target the popup elements directly. */

/* Ported faithfully from the design-system demo (leapfrog-ui.css, the
   .ag-filter-menu .ag-set-filter block). The popup (.ag-filter-menu) is
   tinted; the set filter itself is a WHITE inset card (search + option list)
   floating on that tint, with the native AG search box left intact so its
   magnifying-glass icon shows. Scoped to .ag-filter-menu to match the demo and
   avoid touching the Filters Tool Panel. */
.ag-filter-menu .ag-set-filter {
  margin: 12px;
  width: auto !important;
  padding: 8px;
  background: var(--lp-color-surface, #ffffff);
  border-radius: var(--lp-radius, 6px);
  font-family: var(--lp-font-family, 'Inter', -apple-system, sans-serif);
  font-size: 13px;
  color: var(--lp-color-text, #31374a);
}

/* Native search box: keep AG Grid's own layout (and its search icon). Only the
   bottom spacing is set, matching the demo. */
.ag-filter-menu .ag-set-filter .ag-mini-filter {
  margin: 0 0 8px;
}

/* Option list: cap at six rows like the demo, let AG own the row height. */
.ag-filter-menu .ag-set-filter-list,
.ag-filter-menu .ag-set-filter-list .ag-virtual-list-viewport {
  height: auto;
  min-height: 0;
  max-height: calc(var(--ag-list-item-height, 40px) * 6);
}

.ag-filter-menu .ag-filter-no-matches {
  height: auto;
  padding: 8px 0;
}

/* The white card already provides the inset; the row keeps AG's own padding. */
.ag-filter-menu .ag-set-filter-item {
  padding-inline: 0;
}

/* Footer buttons (Apply/Reset) */
.ag-filter-apply-panel {
  display: flex;
  gap: 8px;
  padding: 8px 12px;
  border-top: 1px solid var(--lp-color-border, #e3e6ed);
  justify-content: flex-end;
}

.ag-filter-apply-panel button {
  font-family: var(--lp-font-family, 'Inter', -apple-system, sans-serif);
  font-size: 12px;
  font-weight: 600;
  padding: 6px 14px;
  border-radius: var(--lp-radius, 6px);
  cursor: pointer;
  border: 1px solid var(--lp-color-border-field, #cbd0dd);
  background: var(--lp-color-surface, #ffffff);
  color: var(--lp-color-text, #31374a);
}

/* Apply button — primary styling */
.ag-filter-apply-panel button:last-child {
  background: var(--lp-color-primary, #005390);
  border-color: var(--lp-color-primary, #005390);
  color: var(--lp-color-surface, #ffffff);
}

.ag-filter-apply-panel button:last-child:hover {
  background: var(--lp-color-primary-hover, #032843);
  border-color: var(--lp-color-primary-hover, #032843);
}

/* Reset button — secondary/ghost styling */
.ag-filter-apply-panel button:first-child:not(:last-child) {
  background: var(--lp-color-surface, #ffffff);
  border-color: var(--lp-color-border-field, #cbd0dd);
  color: var(--lp-color-text, #31374a);
}

.ag-filter-apply-panel button:first-child:not(:last-child):hover {
  background: var(--lp-color-hover, #f3f8fc);
}

/* Filter popup container — card-like surface. The governed column menu is
   excluded: like the design-system menu it keeps AG Quartz's native menu
   surface (background, border, shadow) from the theme. */
.ag-popup .ag-filter,
.ag-popup .ag-menu.ag-filter-menu,
.ag-popup .ag-menu:not(.lp-datagrid-column-menu):not(.lp-datagrid-column-submenu) {
  border: 1px solid var(--lp-color-border, #e3e6ed) !important;
  border-radius: var(--lp-radius, 6px) !important;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.08) !important;
  overflow: hidden;
}

/* White surface for everything EXCEPT the text/number filter-menu, whose body
   is tinted (rule further down). The filter-menu is excluded here so a lower
   specificity tint rule does not have to out-specify a white !important set on
   .ag-popup .ag-menu.ag-filter-menu (0,3,0). */
.ag-popup .ag-filter,
.ag-popup .ag-menu:not(.ag-filter-menu):not(.lp-datagrid-column-menu):not(.lp-datagrid-column-submenu) {
  background: var(--lp-color-surface, #ffffff) !important;
}

/* ─── Governed Column Menu (design-system alignment) ──────────────────── */
/* Ported from design-system/src/ui/leapfrog-ui.css (.leapfrog-grid-column-menu).
   The LP column header menu composes native AG Grid commands with LP-owned
   management/reset entry points. The popup is tagged lp-datagrid-column-menu
   by postProcessPopup. Like the filter popups above, it is portaled to body,
   so these rules target the popup directly and are shared with the Web
   Component via DATA_GRID_POPUP_STYLES.

   Design intent: text-only commands (no decorative icon gutter) except for
   checked-state ticks; thin 1px separators; a single inset left indicator for
   the active/focused row (no full-row highlight); and a passive, labelled
   "Global Grid Settings" separator rendered as a table row. */

/* Surface, text colour, active-row background and command font all come from
   the AG Quartz theme (font + size follow the active density tier), exactly as
   in the design system. The only surface value the DS gets from its theme that
   the LP grid theme does not share is the 6px radius (the LP theme uses 0 for
   flush listing grids), so it is restored here for the menu alone. */
.ag-popup .lp-datagrid-column-menu,
.ag-popup .lp-datagrid-column-submenu {
  border-radius: var(--lp-radius, 6px);
}

/* Text-only commands, except checked-state icons. */
.ag-popup .lp-datagrid-column-menu .ag-menu-list {
  padding-block: 0;
}

/* Thin dividers between command groups (the labelled section is excluded). */
.ag-popup .lp-datagrid-column-menu .ag-menu-separator:not(.lp-datagrid-column-menu-section) {
  height: var(--ag-border-width, 1px);
}

/* Native menus focus items on hover too. Keep one inset left indicator for
   both pointer and keyboard navigation, without boxing the whole row. */
.ag-popup .lp-datagrid-column-menu .ag-menu-option-active,
.ag-popup .lp-datagrid-column-menu .ag-menu-option:focus-visible {
  box-shadow: inset 3px 0 0 0 var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
}

/* Hide non-tick icons in the option gutter. */
.ag-popup .lp-datagrid-column-menu .ag-menu-option-icon > :not(.ag-icon-tick) {
  display: none;
}

/* Remove the decorative icon gutter. Checked submenu choices retain their
   shared state-indicator column, and disclosure arrows remain untouched. */
.ag-popup .lp-datagrid-column-menu .ag-menu-list:not(:has(> .ag-menu-option[aria-checked])) > .ag-menu-option > .ag-menu-option-icon,
.ag-popup .lp-datagrid-column-menu .ag-menu-list:not(:has(> .ag-menu-option[aria-checked])) > .ag-menu-separator > :first-child,
.ag-popup .lp-datagrid-column-menu .lp-datagrid-column-menu-section > .ag-menu-option-icon {
  display: none;
}

/* A passive, labelled separator: never styled or focused as a menu command. */
.ag-popup .ag-menu .lp-datagrid-column-menu-section {
  display: table-row;
  height: auto;
  color: var(--lp-color-text-muted, #525b75);
  font-family: var(--lp-font-family, 'Nunito Sans', 'Open Sans', Arial, sans-serif);
  font-size: 10px;
  font-weight: 700;
  line-height: 1.5;
  background: transparent;
}

/* Block padding only: inline padding stays AG Grid's native per-cell padding.
   The menu is a CSS table, so inline padding on the (empty) shortcut/pointer
   cells of this row would widen those columns for every row. */
.ag-popup .ag-menu .lp-datagrid-column-menu-section > span {
  display: table-cell;
  padding-block: 12px 4px;
  border-top: 1px solid var(--lp-color-border, #e3e6ed);
  white-space: nowrap;
}

/* ─── Governed Column Chooser (design-system alignment) ───────────────── */
/* The "Manage Columns" / "Choose columns" command opens AG Grid's NATIVE
   column chooser (api.showColumnChooser()). The design system does not build a
   replacement modal — it keeps the native chooser and themes its surface
   (design-system/components/organisms/grid-floating-tool-panel.yaml). The popup
   is tagged lp-datagrid-column-chooser by postProcessPopup. It is portaled to
   document.body, so these rules target the popup directly and are shared with
   the Web Component via DATA_GRID_POPUP_STYLES.

   This is a FAITHFUL PORT of the governed .leapfrog-grid-column-chooser rules
   in design-system/src/ui/leapfrog-ui.css (title-bar close button lines
   ~2787-2821; chooser surface, header, search, and option rows lines
   ~3245-3346), with design-system --lf-* tokens mapped to this library's
   --lp-* tokens:
     --lf-radius            → --lp-radius
     --lf-field-border      → --lp-color-border-field
     --lf-input-border      → --lp-color-border-input
     --lf-text              → --lp-color-text
     --lf-muted             → --lp-color-text-muted
     --lf-surface           → --lp-color-surface
     --lf-primary           → --lp-color-primary
     --lf-font              → --lp-font-family
     --lf-icon-font         → --lp-font-family-icon
     --lf-control-height    → --lp-control-height-md (40px)
     --lf-input-focus-ring  → --lp-color-input-focus-ring
   Token-only; no raw hex except fallbacks. */

/* Popup surface — fixed governed geometry (DS lines ~3245-3254). */
.ag-popup .lp-datagrid-column-chooser {
  width: min(352px, calc(100vw - 32px)) !important;
  min-width: 0 !important;
  max-width: calc(100vw - 32px) !important;
  height: min(360px, calc(100vh - 32px)) !important;
  min-height: 0 !important;
  max-height: calc(100vh - 32px) !important;
  border-radius: var(--lp-radius, 6px) !important;
  overflow: hidden;
  font-family: var(--lp-font-family, 'Nunito Sans', 'Open Sans', Arial, sans-serif);
  color: var(--lp-color-text, #31374a);
}

/* Title bar + close button — the close maps to the canonical quiet 24×24
   IconButton with a Font Awesome close glyph (DS lines ~2787-2821, 3256-3292).
   The 56px height, bottom border, and 16px/700 title come from the DS theme's
   panelTitleBar* params; the LP theme omits them, so pin the governed values on
   the chooser only (browser-verified — the title was unstyled before). */
.ag-popup .lp-datagrid-column-chooser .ag-panel-title-bar {
  height: 56px;
  min-height: 56px;
  padding: 0 8px 0 16px;
  border-bottom: 1px solid var(--lp-color-border-field, #cbd0dd);
  background: var(--lp-color-surface, #ffffff);
}

.ag-popup .lp-datagrid-column-chooser .ag-panel-title-bar-title {
  font-family: var(--lp-font-family, 'Nunito Sans', 'Open Sans', Arial, sans-serif);
  font-size: 16px;
  font-weight: 700;
  line-height: 1.2;
  color: var(--lp-color-text, #31374a);
}

.ag-popup .lp-datagrid-column-chooser .ag-panel-title-bar-button {
  width: 24px;
  min-width: 24px;
  height: 24px;
  min-height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  border-radius: var(--lp-radius, 6px);
  color: var(--lp-color-text-muted, #525b75);
  background: transparent;
  cursor: pointer;
  font-size: 16px;
  line-height: 1;
}

.ag-popup .lp-datagrid-column-chooser .ag-panel-title-bar-button:hover {
  border: 0;
  color: var(--lp-color-primary, #005390);
  background: transparent;
}

.ag-popup .lp-datagrid-column-chooser .ag-panel-title-bar-button:focus-visible {
  border: 0;
  color: var(--lp-color-primary, #005390);
  background: transparent;
  outline: 0;
  box-shadow: 0 0 0 4px var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
}

/* Replace AG Grid's default close icon with the DS Font Awesome close glyph. */
.ag-popup .lp-datagrid-column-chooser .ag-panel-title-bar-button-icon {
  width: 1.25em;
  min-width: 1.25em;
  height: 1em;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: currentcolor;
  font-family: var(--lp-font-family-icon, 'Font Awesome 7 Pro');
  font-size: 16px;
  font-style: normal;
  font-weight: var(--lp-font-weight-icon, 900);
  line-height: 1;
  text-rendering: auto;
}

.ag-popup .lp-datagrid-column-chooser .ag-panel-title-bar-button-icon::before {
  content: '\\f00d';
  width: auto;
  height: auto;
  display: inline;
  color: currentcolor;
  background: transparent;
  font: inherit;
  mask: none;
  -webkit-mask: none;
}

/* Header band holding the search field (DS lines ~3294-3298). */
.ag-popup .lp-datagrid-column-chooser .ag-column-select-header {
  gap: 12px;
  border-bottom: 1px solid var(--lp-color-border-field, #cbd0dd);
  padding: 12px 16px;
}

/* Search field — full-width governed input, native decorations stripped
   (DS lines ~3300-3340). */
.ag-popup .lp-datagrid-column-chooser .ag-column-select-header-filter-wrapper {
  height: auto;
  min-width: 0;
}

.ag-popup .lp-datagrid-column-chooser .ag-column-select-header-filter {
  width: 100%;
  min-width: 0;
}

.ag-popup .lp-datagrid-column-chooser .ag-column-select-header-filter::before,
.ag-popup .lp-datagrid-column-chooser .ag-column-select-header-filter::after {
  content: none;
  display: none;
}

/* The search input is the element that computed to Arial before the fix (it
   does not inherit the popup-root font), so set the governed font explicitly
   here. The second selector covers AG Grid builds that render the bare input
   without the -header-filter wrapper. */
.ag-popup .lp-datagrid-column-chooser .ag-column-select-header-filter .ag-input-field-input,
.ag-popup .lp-datagrid-column-chooser .ag-column-select-header input {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  height: var(--lp-control-height-md, 40px);
  padding: 0 24px;
  border: 1px solid var(--lp-color-border-input, #9fa6bc);
  border-radius: var(--lp-radius, 6px);
  outline: 0;
  color: var(--lp-color-text, #31374a);
  background: var(--lp-color-surface, #ffffff);
  font-family: var(--lp-font-family, 'Nunito Sans', 'Open Sans', Arial, sans-serif);
  font-size: 13px;
  font-weight: 400;
}

.ag-popup .lp-datagrid-column-chooser .ag-column-select-header-filter .ag-input-field-input::placeholder,
.ag-popup .lp-datagrid-column-chooser .ag-column-select-header input::placeholder {
  color: var(--lp-color-text-muted, #525b75);
  opacity: 1;
}

.ag-popup .lp-datagrid-column-chooser .ag-column-select-header-filter .ag-input-field-input:focus,
.ag-popup .lp-datagrid-column-chooser .ag-column-select-header input:focus {
  border-color: var(--lp-color-primary, #005390);
  box-shadow: 0 0 0 var(--lp-focus-ring-width, 4px) var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
}

/* The option-row HEIGHT is NOT set here. The chooser is a VIRTUAL list: AG Grid
   computes each row's inline top offset and the viewport scroll height from the
   theme's listItemHeight JS param (see theme.ts), so forcing the height via CSS
   alone desyncs the box from the positioning math and clips the first/last
   rows. Row height therefore lives in theme.ts (listItemHeight: 48), and the
   box fills it via AG Grid's base height:100% -- do NOT re-introduce a CSS
   height/min-height here. */

/* Option row -- DS sets ONLY gap + padding-inline here (leapfrog-ui.css
   :3342-3345). AG Grid's base rules already give the row height:100% (filling
   the virtual-list-item sized by listItemHeight) plus display:flex and
   align-items:center, so we must NOT re-declare height/min-height/display. */
.ag-popup .lp-datagrid-column-chooser .ag-column-select-column {
  gap: 8px;
  padding-inline: 4px 8px;
}

/* Option label — keep the governed font explicitly (same non-inheritance that
   made the search input Arial). */
.ag-popup .lp-datagrid-column-chooser .ag-column-select-column-label {
  font-family: var(--lp-font-family, 'Nunito Sans', 'Open Sans', Arial, sans-serif);
  font-size: 13px;
  color: var(--lp-color-text, #31374a);
}

/* NOTE on checkboxes and label typography:
   The chooser's checkbox (box, 4px radius, #9fa6bc off-border, #23890b green
   fill, white check/indeterminate glyph) and its label typography are produced
   by the AG Grid Theming API — createGridTheme() in ./theme.ts sets the
   checkbox* params (checkboxCheckedBackgroundColor #23890b, checkboxBorderRadius
   4, checkboxUncheckedBorderColor #9fa6bc, checkboxCheckedShapeColor #ffffff,
   etc.), which AG Grid emits as GLOBAL CSS (.ag-checkbox-input-wrapper { … }
   using an SVG --ag-checkbox-checked-shape-image mask), and that cascades into
   the document.body popup. This matches the design system: the DS does NOT add a
   chooser-scoped checkbox override either — its only checkbox CSS
   (.ag-runtime-shell …, leapfrog-ui.css:6935-6980) is grid-root-scoped and does
   NOT reach the body popup; the DS chooser relies on the same Theming API glyph.
   We therefore do NOT re-skin the checkbox here (an earlier Font Awesome \f00c
   override fought the theme's SVG mask glyph and depended on the FA font being
   loaded at document.body) and do NOT pin the label font-size (the theme drives
   it per density). The theme params already equal the DS token values. */

/* ─── Rows-per-page list (pagination footer) ──────────────────────────── */
/* AG Grid's native page-size list, tagged lp-datagrid-page-size-list by postProcessPopup
   (tagPageSizeList). Port of the DS .leapfrog-pagination-size-list rules
   (design-system/src/ui/leapfrog-ui.css ~8405-8423), checked against a live DS render:
   full-width 40px white rows with regular dark text, no check. AG Grid keeps one highlight
   (.ag-active-item, mirrored to aria-selected): it starts on the current size when the list
   opens and follows the pointer and the arrow keys; the highlighted row is bold primary blue
   on the faint pale-blue fill, exactly as in the DS. Text size follows the grid's density
   font size (--ag-font-size), as the DS list does.
   The list's default popup parent is the grid root, inside .lp-datagrid-container (and inside
   the <lp-data-grid> shadow root). A consumer popupParent such as document.body renders it
   outside both, so these rules are not container-scoped and ship to document.head with
   DATA_GRID_POPUP_STYLES; :root --lp-* tokens and the fallbacks still apply there, the same
   as for the filter and column-menu popups. The 6px radius comes from the DS theme
   (borderRadius --lf-radius), which the LP grid theme sets to 0 for flush listing grids. */

.ag-select-list.lp-datagrid-page-size-list {
  box-sizing: border-box;
  padding: 0;
  overflow-y: auto;
  border-radius: var(--lp-radius, 6px);
  background: var(--lp-color-surface, #ffffff);
  font-family: var(--lp-font-family, 'Nunito Sans', 'Open Sans', Arial, sans-serif);
  font-size: var(--ag-font-size, 13px);
}

.lp-datagrid-page-size-list .ag-select-list-item {
  box-sizing: border-box;
  width: 100%;
  height: var(--lp-control-height-md, 40px);
  min-height: var(--lp-control-height-md, 40px);
  padding-inline: 12px;
  background: var(--lp-color-surface, #ffffff);
  color: var(--lp-color-text, #31374a);
  font-weight: 400;
}

.lp-datagrid-page-size-list .ag-select-list-item.ag-active-item,
.lp-datagrid-page-size-list .ag-select-list-item[aria-selected='true'] {
  background: var(--lp-color-hover, #f3f8fc);
  color: var(--lp-color-primary, #005390);
  font-weight: 700;
}

/* ─── Master/Detail (Row Expandable) ──────────────────────────────────── */

/* Detail panel container */
.lp-datagrid-container .ag-details-row {
  padding: 12px 16px 12px 44px;
  background: var(--lp-color-subtle, #f8fafc);
  border-bottom: 1px solid var(--lp-color-border, #e3e6ed);
}

/* Detail grid wrapper — subtle inset look */
.lp-datagrid-container .ag-details-grid {
  border: 1px solid var(--lp-color-border, #e3e6ed);
  border-radius: var(--lp-radius, 6px);
  overflow: hidden;
  background: var(--lp-color-surface, #ffffff);
}

/* Expand/collapse icon cell */
.lp-datagrid-container .ag-cell.ag-cell-expandable,
.lp-datagrid-container .ag-group-expanded,
.lp-datagrid-container .ag-group-contracted {
  cursor: pointer;
}

/* Expand icon colour */
.lp-datagrid-container .ag-icon-tree-open,
.lp-datagrid-container .ag-icon-tree-closed {
  color: #181D1F;
}

/* Override expand/collapse icons with the Font Awesome Classic chevron */
.lp-datagrid-container .ag-group-contracted .ag-icon-tree-closed,
.lp-datagrid-container .ag-group-expanded .ag-icon-tree-open {
  font-family: var(--lp-font-family-icon, 'Font Awesome 7 Pro') !important;
  font-weight: var(--lp-font-weight-icon, 900) !important;
  font-size: 12px !important;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  color: #181D1F;
  width: 16px;
  height: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

/* Hide AG Grid's default icon content */
.lp-datagrid-container .ag-group-contracted .ag-icon-tree-closed::before,
.lp-datagrid-container .ag-group-expanded .ag-icon-tree-open::before {
  font-family: var(--lp-font-family-icon, 'Font Awesome 7 Pro') !important;
  font-weight: var(--lp-font-weight-icon, 900) !important;
}

/* Collapsed state: chevron-right */
.lp-datagrid-container .ag-group-contracted .ag-icon-tree-closed::before {
  content: '\\f054' !important;
}

/* Expanded state: chevron-down */
.lp-datagrid-container .ag-group-expanded .ag-icon-tree-open::before {
  content: '\\f078' !important;
}

/* Master row with expanded detail — subtle left accent */
.lp-datagrid-container .ag-row-group-expanded {
  border-left: 3px solid var(--lp-color-primary, #005390);
}

/* === GRID-138 Column Filter Popup (text filter: operators, AND/OR, footer) === */
/* Filter popup container: card-like surface.
   NOTE: the filter-menu (text / number condition popup) is intentionally
   EXCLUDED from the surface-white background here, so its tinted body (set
   below) can win. The border / radius / shadow still apply to it. The generic
   .ag-menu (column menu, set-filter) keeps the white surface. */
.ag-popup .ag-filter,
.ag-popup .ag-menu.ag-filter-menu,
.ag-popup .ag-menu {
  border: 1px solid var(--lp-color-border, #e3e6ed) !important;
  border-radius: var(--lp-radius, 6px) !important;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.08) !important;
  overflow: hidden;
}

/* Standalone .ag-filter popups (not wrapped in a filter-menu) and non-filter
   menus keep the white surface. The .ag-filter INSIDE a .ag-filter-menu is left
   transparent (rule further down) so the menu's tint shows through. */
.ag-popup > .ag-filter,
.ag-popup .ag-menu:not(.ag-filter-menu) {
  background: var(--lp-color-surface, #ffffff) !important;
}

/* Column Filter Popup geometry + body (design-system alignment).
   Ported from design-system leapfrog-ui.css (.ag-filter-menu). Gives the text /
   number filter popup the governed width, the subtle tinted body background, and
   the condition-body padding/gap that match the demo. */
.ag-popup .ag-filter-menu,
.ag-filter-menu {
  width: min(352px, calc(100vw - 24px)) !important;
  min-width: 0;
  max-width: calc(100vw - 24px);
  /* Pale blue-grey tint. !important + .ag-popup prefix so it beats the
     card-surface rule above. */
  background: #eef2f7 !important;
}

/* Inner filter wrappers stay transparent so the menu tint shows through the
   whole body. The footer re-paints itself white (rule below). */
.ag-filter-menu .ag-filter,
.ag-filter-menu .ag-filter-wrapper,
.ag-filter-menu .ag-filter-body-wrapper,
.ag-filter-menu .ag-simple-filter-body-wrapper {
  background: transparent !important;
}

/* ─── Compact date filter (native agDateColumnFilter + custom date input) ─ */
/* The date column uses AG Grid's NATIVE date filter with a custom Month / Day /
   Year date input (DateFilterInput -> CompactDateInput, class lp-compact-date).
   This block is ported by reference from the design-system compact date picker
   (.compact-date / .ag-runtime-compact-date), translated to LP --lp-* tokens
   and lp-* class names, with no runtime dependency on the design system. The
   operator dropdown ("Single Day" / "Date Range") and the native Apply panel
   are AG Grid's own, laid out to match the prototype: operator at the TOP, the
   controls on a white band inside a pale-tinted popup, and the footer with
   Close at the LEFT and Clear / Apply at the right. */

/* Accessible-only label text used by the date segments. */
.lp-visually-hidden {
  position: absolute !important;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  border: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
}

/* The three Month / Day / Year fields on one row, with the label spanning. */
.lp-compact-date {
  position: relative;
  display: grid;
  box-sizing: border-box;
  grid-template-columns: minmax(0, 112fr) minmax(0, 84fr) minmax(0, 76fr);
  grid-template-rows: auto 40px;
  column-gap: 6px;
  row-gap: 4px;
  width: min(284px, 100%);
  max-width: 100%;
  align-items: center;
  padding: 0;
  font-family: var(--lp-font-family, 'Nunito Sans', 'Open Sans', Arial, sans-serif);
}

.lp-compact-date__label {
  grid-column: 1 / -1;
  color: var(--lp-color-text, #31374a);
  font-size: 14px;
  font-weight: 700;
  line-height: 20px;
}

.lp-compact-date__field {
  position: relative;
  display: block;
  height: 40px;
  min-width: 0;
  border: 1px solid var(--lp-color-border, #e3e6ed);
  border-radius: var(--lp-radius, 6px);
  color: var(--lp-color-text, #31374a);
  background: var(--lp-color-surface, #ffffff);
  font: inherit;
}

.lp-compact-date__field input {
  width: 100%;
  height: 100%;
  min-width: 0;
  border: 0;
  border-radius: inherit;
  padding: 0 28px 0 10px;
  color: inherit;
  background: transparent;
  font: inherit;
  font-size: 13px;
  outline: 0;
}

/* Clears the 40px split calendar segment. */
.lp-compact-date__field--day input {
  padding-right: 40px;
}

.lp-compact-date__field input::-webkit-calendar-picker-indicator {
  display: none !important;
}

.lp-compact-date__field:focus-within {
  border-color: var(--lp-color-primary, #005390);
  outline: 0;
  box-shadow: 0 0 0 4px var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
}

/* Trailing icon slot. The Month / Year fields show a down chevron; the Day
   field shows a clickable calendar button. Both use the shared DataGrid icon
   font via ::before, matching the other DataGrid glyphs. */
.lp-compact-date__field-icon {
  position: absolute;
  top: 50%;
  right: 10px;
  color: var(--lp-color-primary, #005390);
  font-size: 11px;
  pointer-events: none;
  transform: translateY(-50%);
}

.lp-compact-date__field-icon::before {
  font-family: var(--lp-font-family-icon, 'Font Awesome 7 Pro');
  font-style: normal;
  font-weight: var(--lp-font-weight-icon, 900);
  line-height: 1;
  text-rendering: auto;
}

/* Chevron-down for the Month and Year fields. */
.lp-compact-date__chevron::before {
  content: '\\f078';
}

/* Day field trailing control: a button that opens the calendar. It is a split
   segment of the Day field, as in the design system (.compact-date__calendar):
   40px wide, full field height, a divider on its left and square on the joining
   side. Inside the grid filter it shows a down chevron matching Month / Year (the
   prototype hides the calendar glyph and draws a chevron). */
.lp-compact-date__calendar {
  position: absolute;
  top: -1px;
  right: -1px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: 40px;
  height: 40px;
  border: 0;
  border-left: 1px solid var(--lp-color-border, #e3e6ed);
  border-radius: 0 var(--lp-radius, 6px) var(--lp-radius, 6px) 0;
  padding: 0;
  color: var(--lp-color-text-muted, #525b75);
  background: transparent;
  font-size: 11px;
  cursor: pointer;
  pointer-events: auto;
  transform: none;
}
.lp-compact-date__calendar:hover {
  background: var(--lp-color-primary-highlight, #d8eaf6);
}
.lp-compact-date.is-calendar-open .lp-compact-date__calendar {
  background: var(--lp-color-hover, #f3f8fc);
}

.lp-compact-date__calendar::before {
  content: '\\f078';
  font-family: var(--lp-font-family-icon, 'Font Awesome 7 Pro');
  font-style: normal;
  font-weight: var(--lp-font-weight-icon, 900);
  line-height: 1;
  text-rendering: auto;
}

/* Flip the chevron when the calendar is open. */
.lp-compact-date.is-calendar-open .lp-compact-date__calendar::before {
  transform: rotate(180deg);
}

.lp-compact-date__calendar:focus-visible {
  outline: 2px solid var(--lp-color-primary, #005390);
  outline-offset: 2px;
  border-radius: 2px;
}

/* The popup month grid, anchored under the fields. */
.lp-compact-date__month {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 12;
  grid-column: 1 / -1;
  display: grid;
  box-sizing: border-box;
  /* Match the Month / Day / Year row width exactly so all 7 weekday columns
     stay inside the filter panel instead of overflowing past its right edge. */
  width: 100%;
  max-width: 100%;
  min-width: 0;
  gap: 6px;
  margin: 0;
  border: 1px solid var(--lp-color-border, #e3e6ed);
  border-radius: var(--lp-radius, 6px);
  padding: 6px 10px 10px;
  background: var(--lp-color-surface, #ffffff);
  box-shadow: 0 8px 20px rgba(49, 55, 74, 0.14);
}

/* Month / Year option list: sits directly under its field, scrolls, and uses
   the application surface colours (replaces the browser's native datalist). */
.lp-compact-date__options {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 14;
  box-sizing: border-box;
  width: 100%;
  min-width: 96px;
  max-height: 200px;
  overflow-y: auto;
  overscroll-behavior: contain;
  border: 1px solid var(--lp-color-border, #e3e6ed);
  border-radius: var(--lp-radius, 6px);
  padding: 4px;
  color: var(--lp-color-text, #31374a);
  background: var(--lp-color-surface, #ffffff);
  box-shadow: 0 8px 20px rgba(49, 55, 74, 0.14);
}

.lp-compact-date__field--year .lp-compact-date__options {
  left: auto;
  right: 0;
}

.lp-compact-date__option {
  padding: 8px 10px;
  border-radius: 4px;
  font-size: 13px;
  line-height: 20px;
  cursor: pointer;
  white-space: nowrap;
}

.lp-compact-date__option:hover,
.lp-compact-date__option[data-active='true'] {
  background: var(--lp-color-primary-highlight, #d8eaf6);
}

.lp-compact-date__option[aria-selected='true'] {
  color: var(--lp-color-primary, #005390);
  font-weight: 700;
}

.lp-compact-date__weekdays,
.lp-compact-date__week {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  width: 100%;
  min-width: 0;
  gap: 2px;
}

.lp-compact-date__days {
  display: grid;
  min-width: 0;
  gap: 2px;
}

.lp-compact-date__weekdays span {
  display: grid;
  min-height: 20px;
  place-items: center;
  color: var(--lp-color-text-muted, #525b75);
  font-size: 13px;
  font-weight: 700;
  line-height: 20px;
}

.lp-compact-date__day {
  min-width: 0;
  min-height: 36px;
  border: 1px solid transparent;
  border-radius: var(--lp-radius, 6px);
  color: var(--lp-color-text, #31374a);
  background: transparent;
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}

.lp-compact-date__day:hover {
  background: var(--lp-color-primary-highlight, #d8eaf6);
}

.lp-compact-date__day:focus-visible {
  outline: 2px solid var(--lp-color-primary, #005390);
  outline-offset: -2px;
}

.lp-compact-date__day.is-today {
  border-color: var(--lp-color-primary, #005390);
}

.lp-compact-date__day.is-selected {
  border-color: var(--lp-color-primary, #005390);
  color: #ffffff;
  background: var(--lp-color-primary, #005390);
  font-weight: 700;
}

/* The native date filter popup that hosts the compact input. Matches the
   prototype .ag-filter-menu layout faithfully:
   - the OUTER popup carries a pale tint;
   - the operator + Start + Month/Day/Year sit on an INNER WHITE band inset from
     the tinted edge;
   - the operator select is position:static at the TOP (natural DOM order), NOT
     absolutely pinned into the footer;
   - overflow is visible up the chain so the calendar popover is not clipped.
   Scoped with :has to the compact date input so other filters are untouched. */
.ag-filter-menu:has(.lp-compact-date),
.ag-popup .ag-filter-menu:has(.lp-compact-date) {
  width: min(306px, calc(100vw - 24px)) !important;
  max-height: none !important;
  overflow: visible !important;
  /* Pale tint on the outer popup (a mix of the primary highlight, border and
     surface), the design-system --lf-grid-filter-background equivalent. */
  background: color-mix(
    in srgb,
    color-mix(in srgb, var(--lp-color-primary-highlight, #d8eaf6) 30%, var(--lp-color-border, #e3e6ed)) 75%,
    var(--lp-color-surface, #ffffff)
  ) !important;
}

/* The operator + Start + fields sit on a white rounded band inset from the
   tinted popup edge. */
.ag-filter-menu .ag-simple-filter-body-wrapper:has(.lp-compact-date) {
  margin: 12px;
  width: auto !important;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 10px;
  border-radius: var(--lp-radius, 6px);
  background: var(--lp-color-surface, #ffffff) !important;
}

.ag-filter-menu .ag-filter-date-from:has(.lp-compact-date),
.ag-filter-menu .ag-filter-date-to:has(.lp-compact-date) {
  margin-inline: 0;
  padding: 0;
}

.ag-filter-menu .ag-filter-date-to:has(.lp-compact-date) {
  margin-top: 10px;
}

/* Operator ("Single Day" / "Date Range") select: the NATIVE agDateColumnFilter
   operator picker, kept at the TOP via natural DOM order + position:static and
   full width. (The old absolute bottom-left pin is intentionally NOT used — it
   hid the operator off the visible card.) */
.ag-filter-menu .ag-filter:has(.lp-compact-date) .ag-filter-select {
  position: static;
  width: 100%;
  min-width: 0;
  height: 40px;
  margin: 0 0 4px;
}

.ag-filter-menu .ag-filter:has(.lp-compact-date) .ag-filter-select::after {
  content: none;
}

.ag-filter-menu .ag-filter:has(.lp-compact-date) .ag-filter-select .ag-picker-field-wrapper {
  width: 100%;
  height: 100%;
  min-height: 40px;
  padding: 0 10px;
  border: 1px solid var(--lp-color-border-field, #cbd0dd);
  border-radius: var(--lp-radius, 6px);
  color: var(--lp-color-text, #31374a);
  background: var(--lp-color-surface, #ffffff);
}

/* Operator list is portaled; keep it above the filter panel so Single Day /
   Date Range stays visible and clickable when the popup is open. */
.ag-select-list.ag-popup-child {
  z-index: 30 !important;
}

/* Footer: Close on the LEFT (margin-right:auto), Clear + Apply on the RIGHT, on
   a white sticky band with a top border. The Close button is injected by
   addColumnFilterClose (postProcessPopup) with class lp-datagrid-column-filter-close. */
.ag-filter-menu .ag-filter:has(.lp-compact-date) .ag-filter-apply-panel {
  position: sticky;
  bottom: 0;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px;
  border-top: 1px solid var(--lp-color-border, #e3e6ed);
  background: var(--lp-color-surface, #ffffff);
}

.ag-filter-menu .ag-filter:has(.lp-compact-date) .ag-filter-apply-panel .lp-datagrid-column-filter-close {
  margin-right: auto;
}

/* Prevent the popup and its AG Grid ancestors from clipping the calendar
   popover, which is absolutely positioned inside the filter body. */
.lp-datagrid-container .ag-root-wrapper:has(.lp-compact-date),
.ag-popup:has(.lp-compact-date),
.ag-popup .ag-menu:has(.lp-compact-date),
.ag-popup .ag-filter:has(.lp-compact-date),
.ag-popup .ag-filter-wrapper:has(.lp-compact-date),
.ag-popup .ag-filter-body-wrapper:has(.lp-compact-date) {
  overflow: visible !important;
}

.ag-popup:has(.lp-compact-date) {
  z-index: 20;
}

.ag-popup .ag-filter-menu {
  max-height: calc(100dvh - 24px) !important;
  overflow-y: auto !important;
}

.ag-filter-menu .ag-filter,
.ag-filter-menu .ag-filter-wrapper,
.ag-filter-menu .ag-filter-body-wrapper {
  width: 100% !important;
  min-width: 0;
  box-sizing: border-box;
}

/* The text filter's condition body: padded, with gap between the operator
   select, the input, the AND/OR row and the second condition. */
.ag-filter-menu .ag-simple-filter-body-wrapper {
  padding: 12px;
  gap: 12px;
}

.ag-filter-menu .ag-simple-filter-body-wrapper > * {
  margin-block: 0;
}

/* Column Filter Footer: Close (left) + Clear/Apply (right).
   Faithful port of the design-system column-filter footer. The "Close" button
   is injected into the native .ag-filter-apply-panel by addColumnFilterClose()
   (postProcessPopup); AG Grid's own Clear/Apply buttons stay at the right. When
   a filter has no native apply panel, the same button lands in a fallback footer. */
.ag-filter-menu .ag-filter .ag-filter-apply-panel,
.ag-filter-menu .lp-datagrid-column-filter-footer {
  position: sticky;
  bottom: 0;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 8px 12px;
  border-top: 1px solid var(--lp-color-border, #e3e6ed);
  /* Footer stays white against the tinted body. !important beats the inner
     transparency rule above. */
  background: var(--lp-color-surface, #ffffff) !important;
  /* Footer placement is physical even when the grid is RTL. */
  direction: ltr;
}

/* Close: quiet primary text button, pinned to the left of the footer. */
.ag-filter-menu .lp-datagrid-column-filter-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  min-width: 40px;
  min-height: 40px;
  margin-right: auto;
  padding-inline: 12px;
  border: 0;
  border-radius: var(--lp-radius, 6px);
  color: var(--lp-color-primary, #005390);
  background: transparent;
  font-family: var(--lp-font-family, 'Nunito Sans', 'Open Sans', Arial, sans-serif);
  font-size: 13px;
  font-weight: 700;
  line-height: 1.2;
  cursor: pointer;
}

.ag-filter-menu .lp-datagrid-column-filter-close:hover {
  background: var(--lp-color-hover, #f3f8fc);
}

.ag-filter-menu .lp-datagrid-column-filter-close:focus-visible {
  outline: 2px solid var(--lp-color-primary, #005390);
  outline-offset: -2px;
}

/* Footer Clear / Apply buttons (demo alignment).
   The pre-existing generic rule (.ag-filter-apply-panel button:last-child)
   paints the LAST button solid primary. Because addColumnFilterClose() prepends
   a Close button, the native Clear becomes :last-child and was wrongly painted
   solid. These rules are scoped to .ag-filter-menu .ag-filter-apply-panel so
   they out-specify the generic rule, and they key off AG Grid's own button
   classes (apply vs clear/reset/cancel) rather than DOM position.
   Demo: Apply = filled primary; Clear / Reset / Cancel = outlined. */
.ag-filter-menu .ag-filter-apply-panel button {
  min-height: 36px;
  padding: 6px 14px;
  border-radius: var(--lp-radius, 6px) !important;
  border: 1px solid var(--lp-color-primary, #005390) !important;
  background: var(--lp-color-surface, #ffffff) !important;
  color: var(--lp-color-primary, #005390) !important;
  font-family: var(--lp-font-family, 'Nunito Sans', 'Open Sans', Arial, sans-serif);
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}

.ag-filter-menu .ag-filter-apply-panel button:hover {
  background: var(--lp-color-hover, #f3f8fc) !important;
}

/* Apply button only: filled primary. */
.ag-filter-menu .ag-filter-apply-panel .ag-filter-apply-panel-apply-button {
  border-color: var(--lp-color-primary, #005390) !important;
  background: var(--lp-color-primary, #005390) !important;
  color: var(--lp-color-surface, #ffffff) !important;
}

.ag-filter-menu .ag-filter-apply-panel .ag-filter-apply-panel-apply-button:hover {
  border-color: var(--lp-color-primary-hover, #032843) !important;
  background: var(--lp-color-primary-hover, #032843) !important;
}

/* Disabled Apply / Clear (set by gateFilterApplyButton when there is nothing to
   apply or clear): greyed out and inert, so the state is visibly different from
   the enabled buttons. Placed after the Apply / hover rules and out-specifies them. */
.ag-filter-menu .ag-filter-apply-panel button:disabled,
.ag-filter-menu .ag-filter-apply-panel button:disabled:hover,
.ag-filter-menu .ag-filter-apply-panel .ag-filter-apply-panel-apply-button:disabled,
.ag-filter-menu .ag-filter-apply-panel .ag-filter-apply-panel-apply-button:disabled:hover {
  border-color: var(--lp-color-border, #e3e6ed) !important;
  background: var(--lp-color-disabled-bg, #f3f5f8) !important;
  color: var(--lp-color-input-disabled-text, #8a94ad) !important;
  cursor: not-allowed;
  opacity: 0.8;
}

/* The injected Close is a borderless text button, not an outlined one:
   override the generic outlined button rule above for it. */
.ag-filter-menu .ag-filter-apply-panel .lp-datagrid-column-filter-close {
  border: 0 !important;
  background: transparent !important;
  color: var(--lp-color-primary, #005390) !important;
}

.ag-filter-menu .ag-filter-apply-panel .lp-datagrid-column-filter-close:hover {
  background: var(--lp-color-hover, #f3f8fc) !important;
}

/* Column filter inputs / operator selects (demo alignment). Also applied to the same controls
   inside the floating Filters dialog (.lp-datagrid-filter-panel__host) so both surfaces look identical.
   The theme params (inputHeight / inputBorderRadius / inputBorder) are not
   reliably reaching the portaled filter-menu popup, so pin the geometry here
   explicitly. Targets the condition text inputs and the operator select. */
.ag-filter-menu .ag-filter-body input.ag-input-field-input,
.ag-filter-menu .ag-picker-field-wrapper,
.ag-filter-menu .ag-filter-select .ag-picker-field-wrapper,
.ag-filter-menu .ag-select .ag-picker-field-wrapper,
.lp-datagrid-filter-panel__host .ag-filter-body input.ag-input-field-input,
.lp-datagrid-filter-panel__host .ag-picker-field-wrapper {
  min-height: 40px !important;
  border: 1px solid var(--lp-color-border-field, #cbd0dd) !important;
  border-radius: var(--lp-radius, 6px) !important;
  background: var(--lp-color-surface, #ffffff) !important;
  box-sizing: border-box;
}

/* Reserve a left gutter so the native search icon (.ag-input-field-icon, shown
   in the popup text filter, unlike the floating-filter row where it is hidden)
   does not collide with the placeholder / typed text. The icon is anchored into
   that gutter below. Matches the demo. */
.ag-filter-menu .ag-filter-body input.ag-input-field-input,
.lp-datagrid-filter-panel__host .ag-filter-body input.ag-input-field-input {
  /* Left gutter clears the search icon (anchored at left:10px, ~16px wide).
     24px leaves a tight, demo-matching gap between icon and text. */
  padding: 6px 10px 6px 24px !important;
}

/* Anchor the native search icon inside the reserved left gutter, vertically
   centered, so it stops overlapping the text. The input wrapper is the
   positioning context. */
.ag-filter-menu .ag-filter-body .ag-text-field-input-wrapper,
.ag-filter-menu .ag-filter-body .ag-input-wrapper,
.lp-datagrid-filter-panel__host .ag-filter-body .ag-text-field-input-wrapper,
.lp-datagrid-filter-panel__host .ag-filter-body .ag-input-wrapper {
  position: relative;
}

.ag-filter-menu .ag-filter-body .ag-input-field-icon,
.lp-datagrid-filter-panel__host .ag-filter-body .ag-input-field-icon {
  position: absolute;
  left: 10px;
  top: 50%;
  transform: translateY(-50%);
  margin: 0 !important;
  pointer-events: none;
  color: var(--lp-color-text-muted, #525b75);
  z-index: 1;
}

.ag-filter-menu .ag-filter-body input.ag-input-field-input:focus,
.ag-filter-menu .ag-picker-field-wrapper:focus-within,
.lp-datagrid-filter-panel__host .ag-filter-body input.ag-input-field-input:focus,
.lp-datagrid-filter-panel__host .ag-picker-field-wrapper:focus-within {
  border-color: var(--lp-color-primary, #005390) !important;
  box-shadow: 0 0 0 3px var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24)) !important;
  outline: none !important;
}
/* Select disclosure (operator selects such as "Contains" or "Single Day"): the design-system
   chevron, drawn with one mask so every filter select matches. Ported from the design-system
   rules scoped to :is(.grid-floating-tool-panel--filter-list, .ag-filter-menu); applies to the
   column filter popup and to the floating Filters dialog. The mask replaces AG Grid's own
   small-down / small-up glyph; the expanded state rotates the same chevron. */
.ag-filter-menu,
.lp-datagrid-filter-panel__host {
  --lp-filter-disclosure-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M12.521 5.461a.75.75 0 0 1 0 1.06l-4 4a.75.75 0 0 1-1.06 0l-4-4a.75.75 0 0 1 1.06-1.06l3.47 3.47 3.47-3.47a.75.75 0 0 1 1.06 0'/%3E%3C/svg%3E");
}
:is(.ag-filter-menu, .lp-datagrid-filter-panel__host) :is(.ag-icon-small-down, .ag-icon-small-up) {
  --ag-icon-size: 16px;
  color: var(--lp-color-text-muted, #525b75);
}
:is(.ag-filter-menu, .lp-datagrid-filter-panel__host) :is(.ag-icon-small-down, .ag-icon-small-up)::before {
  content: '';
  display: block;
  width: 16px;
  height: 16px;
  background: var(--lp-color-text-muted, #525b75);
  mask: var(--lp-filter-disclosure-mask) center / contain no-repeat;
  transform: rotate(0deg);
}
:is(.ag-filter-menu, .lp-datagrid-filter-panel__host) .ag-icon-small-up::before,
:is(.ag-filter-menu, .lp-datagrid-filter-panel__host) .ag-picker-field-wrapper[aria-expanded='true'] .ag-icon-small-down::before,
:is(.ag-filter-menu, .lp-datagrid-filter-panel__host) [aria-expanded='true'] > .ag-picker-field-wrapper .ag-icon-small-down::before {
  transform: rotate(180deg);
}
/* === end GRID-138 Column Filter Popup === */

/* ─── Row Actions Column (FR-08) ──────────────────────────────────────── */

/* The pinned-right actions cell centers the 3-dot trigger and must let the
   dropdown surface overflow the (narrow) cell rather than clip it. */
.lp-datagrid-container .ag-cell.lp-datagrid-row-actions {
  overflow: visible;
  padding-left: 0 !important;
  padding-right: 0 !important;
}

/* Keep the actions cell free of AG Grid's row/cell hover highlight, so only the
   ⋮ trigger reacts — not the whole pinned cell behind it. Scoped to this column. */
.lp-datagrid-container .ag-row-hover .ag-cell.lp-datagrid-row-actions,
.lp-datagrid-container .ag-cell.lp-datagrid-row-actions.ag-cell-hover,
.lp-datagrid-container .ag-cell.lp-datagrid-row-actions:hover {
  background-color: transparent !important;
}

/* Remove the AG Grid root wrapper's RIGHT border (the vertical line on the far-right
   edge of the grid). The active ⋮ box keeps its own border, and the actions cell's
   left separator (the "shell" line) stays. Top/left/bottom wrapper borders are
   untouched. */
.lp-datagrid-container .ag-root-wrapper {
  border-right: none !important;
}

.lp-datagrid-row-actions-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  width: 100%;
  box-sizing: border-box;
}

/* Center the fixed-size ⋮ trigger in the cell. The trigger keeps its fixed 39px
   size (it does NOT stretch to the cell), so the dots never shift when the menu
   opens — only the border/background appears on the trigger itself. */
.lp-datagrid-row-actions-cell .lp-dropdown-menu {
  width: 100%;
  justify-content: center;
}

`;

/**
 * Popup-specific CSS that targets AG Grid popups rendered at document.body level.
 * These rules are the same as above but exported separately so the Web Component
 * wrapper can inject them into document.head (since shadow DOM can't reach body-level popups).
 *
 * For the React component (light DOM), these rules are already in DATA_GRID_STYLES
 * which renders as a <style> tag in the document — they apply globally.
 *
 * @since 0.11.0
 */
export const DATA_GRID_POPUP_STYLES = DATA_GRID_STYLES.slice(
  DATA_GRID_STYLES.indexOf('/* ─── Set Filter Popup'),
);

/**
 * Row Size floating panel CSS. Rendered as a `<style>` block INSIDE the panel's
 * body-level portal, so the panel stays styled whether the grid lives in the
 * light DOM or inside the `<lp-data-grid>` shadow root (shadow-scoped grid CSS
 * cannot reach a body-level node).
 *
 * @since 0.2.11
 */
export const ROW_SIZE_PANEL_STYLES = `
/* ─── Row Size floating panel (governed column menu) ──────────────────── */
/* Portaled to document.body (so no transformed / overflow-clipped grid
   ancestor can re-base or clip it) and positioned fixed to the viewport
   beneath the clicked column header menu button. */

/* Ported from the design-system grid-floating-tool-panel (--content variant)
   + grid-settings-tool-panel + grid-density-control, token-resolved to --lp-*.
   Source: design-system/src/ui/leapfrog-ui.css. */
.lp-datagrid-row-size-panel {
  position: fixed;
  z-index: 1000;
  width: min(352px, calc(100vw - 32px));
  max-width: calc(100vw - 32px);
  box-sizing: border-box;
  display: grid;
  grid-template-rows: auto auto;
  background: var(--lp-color-surface, #ffffff);
  border: 1px solid var(--lp-color-control-off-border, #9fa6bc);
  border-radius: var(--lp-radius, 6px);
  box-shadow: 4px 4px 12px rgba(0, 0, 0, 0.22);
  font-family: var(--lp-font-family, 'Nunito Sans', 'Open Sans', Arial, sans-serif);
  color: var(--lp-color-text, #31374a);
  overflow: clip;
}

/* .grid-floating-tool-panel__header: 56px band, padding 8px 8px 8px 16px,
   title left + close right, border-bottom field border. */
.lp-datagrid-row-size-panel__header {
  height: 56px;
  min-height: 56px;
  box-sizing: border-box;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  padding: 8px 8px 8px 16px;
  border-bottom: 1px solid var(--lp-color-border-field, #cbd0dd);
  background: var(--lp-color-surface, #ffffff);
  /* Draggable by the header, like the design-system floating tool panel. */
  cursor: move;
  touch-action: none;
  user-select: none;
}

/* Title block wrapper mirrors .dialog-title-block (grid, 4px gap). */
.lp-datagrid-row-size-panel__title-block {
  display: grid;
  gap: 4px;
  min-width: 0;
}

/* .grid-floating-tool-panel .dialog-title: 16px/700, line-height 1.2,
   default text color (NOT primary). */
.lp-datagrid-row-size-panel__title {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.2;
  color: var(--lp-color-text, #31374a);
}

/* .grid-floating-tool-panel__actions: flex, gap 0. */
.lp-datagrid-row-size-panel__actions {
  display: flex;
  align-items: center;
  gap: 0;
}

/* Floating-panel close: 24x24, muted → primary on hover, transparent. */
.lp-datagrid-row-size-panel__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  min-width: 24px;
  height: 24px;
  min-height: 24px;
  padding: 0;
  border: 0;
  border-radius: var(--lp-radius, 6px);
  background: transparent;
  color: var(--lp-color-text-muted, #525b75);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}

.lp-datagrid-row-size-panel__close:hover,
.lp-datagrid-row-size-panel__close:focus-visible {
  color: var(--lp-color-primary, #005390);
  background: transparent;
}

.lp-datagrid-row-size-panel__close:focus-visible {
  outline: var(--lp-focus-ring-width, 4px) solid var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
  outline-offset: 0;
}

/* .grid-settings-tool-panel body: grid, align-content start, gap 0, padding 0.
   The 16px horizontal inset comes from the options/reset rules, not the body. */
.lp-datagrid-row-size-panel__body {
  display: grid;
  align-content: start;
  gap: 0;
  padding: 0;
  width: 100%;
}

.lp-datagrid-row-size-panel__control {
  min-width: 0;
  margin: 0;
  border: 0;
  padding: 0;
}

/* Legend is visually hidden — the panel title is the visible heading. */
.lp-datagrid-row-size-panel__legend {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
}

/* In the settings panel: no top border, 16px horizontal inset. */
.lp-datagrid-row-size-panel__options {
  display: grid;
  border-top: 0;
  padding: 0 16px;
}

/* Option rows: 40px, no dividers (settings-panel override). */
.lp-datagrid-row-size-panel__option {
  min-height: 40px;
  display: flex;
  align-items: center;
  border-bottom: 0;
  color: var(--lp-color-text, #31374a);
  font-size: 13px;
}

/* .choice: full-width, 8px gap, 40px min-height. */
.lp-datagrid-row-size-panel__option .lp-radio-field {
  width: 100%;
  min-height: 40px;
  gap: 8px;
}

/* Design-system radio: 20px indicator (matches LP default) with a 12px dot.
   LP's default dot is 10px, so bump it to 12px here to match .radio.checked. */
.lp-datagrid-row-size-panel__option .lp-radio-indicator__dot {
  width: 12px;
  height: 12px;
}

/* .choice-label in the density control: 13px/700, tight line-height. */
.lp-datagrid-row-size-panel__option .lp-radio-field__text {
  font-size: 13px;
  font-weight: 700;
  line-height: 1.2;
  color: var(--lp-color-text, #31374a);
}

/* Reset is the shared .text-button in a grid-settings-tool-panel: 40px tall,
   full-width minus 32px, left-aligned, 13px/700 blue text, transparent 1px
   border (no horizontal padding). Ported from the design-system
   .text-button base + .grid-settings-tool-panel > .text-button override. */
.lp-datagrid-row-size-panel__reset {
  box-sizing: border-box;
  width: calc(100% - 32px);
  height: var(--lp-control-height-md, 40px);
  margin: 0 16px 8px;
  display: inline-flex;
  align-items: center;
  justify-content: flex-start;
  gap: 8px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: var(--lp-radius, 6px);
  background: var(--lp-color-surface, #ffffff);
  color: var(--lp-color-primary, #005390);
  font-family: var(--lp-font-family, 'Nunito Sans', 'Open Sans', Arial, sans-serif);
  font-size: 13px;
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
  cursor: pointer;
}

.lp-datagrid-row-size-panel__reset:hover {
  background: var(--lp-color-hover, #f3f8fc);
}

.lp-datagrid-row-size-panel__reset:focus-visible {
  border-color: var(--lp-color-primary, #005390);
  box-shadow: 0 0 0 4px var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
  outline: 0;
}
`;
