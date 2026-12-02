/**
 * Inline styles for the line-item grid, transcribed from the design-system line-item rules.
 * Class names are kept identical to the design system. Design-system tokens map to `--lp-*` with literal fallbacks.
 * Injected once per document or shadow root via `useInjectStyles`.
 *
 * @since 0.2.32
 */
export const LINE_ITEM_GRID_STYLE_ID = 'lp-line-item-grid';

export const LINE_ITEM_GRID_CSS = `
   Above the boundary (.leapfrog-line-item-grid-default) the grid is the design-system default. Below it
   (.leapfrog-line-item-grid-labelled) every field wears a label, the controls ride in the line gutter, evicted fields
   pop into a band under the description, and the header row is gone. */
.leapfrog-line-item-grid .lp-datagrid-container {
  height: auto !important;
  min-height: 0 !important;
}
.leapfrog-line-item-grid {
  position: relative;
  width: 100%;
  min-width: 0;
}

.leapfrog-line-item-grid .ag-runtime-shell,
.leapfrog-line-item-grid .ag-root-wrapper,
.leapfrog-line-item-grid .ag-root {
  overflow: visible;
}

.leapfrog-line-item-grid .ag-runtime-shell {
  height: 100%;
  min-height: 0;
}

.leapfrog-line-item-grid .ag-cell {
  display: flex;
  align-items: flex-start;
  line-height: normal;
}

.leapfrog-line-item-grid .ag-runtime-shell:has(.ag-root-wrapper.ag-layout-auto-height) {
  height: auto;
  min-height: 0;
}

/* AG Grid React's outer adapter has an inline 100% height. In auto-height mode
   the row content, not that percentage/min-height, must size the owning pane. */
.leapfrog-line-item-grid .ag-runtime-shell > div:has(> .ag-root-wrapper.ag-layout-auto-height) {
  height: auto !important;
}

.leapfrog-line-item-grid .ag-cell[col-id="itemName"] {
  z-index: 2;
  overflow: visible;
}

/* The wrapper's side borders would make the centre viewport two pixels narrower than the row the plan summed to. */
.leapfrog-line-item-grid .ag-root-wrapper {
  border-right: 0;
  border-left: 0;
}

/* Auto-height grids never scroll vertically, yet AG's fake vertical scrollbar can flicker into view during a re-layout and
   take 15 px from the centre viewport - sideways scroll in a tier that is not allowed any. The pane scrolls; the grid does
   not, so the element is simply not part of this composition. */
.leapfrog-line-item-grid .ag-root-wrapper.ag-layout-auto-height .ag-body-vertical-scroll {
  display: none !important;
}

.leapfrog-line-item-grid .ag-root-wrapper.ag-layout-auto-height .ag-body-viewport {
  width: 100% !important;
}

.leapfrog-line-item-grid .ag-cell[col-id="line"],
.leapfrog-line-item-grid .ag-cell[col-id="select"],
.leapfrog-line-item-grid .ag-cell[col-id="actions"] {
  overflow: hidden;
}

.leapfrog-line-item-grid .ag-floating-bottom {
  position: sticky;
  bottom: 0;
  z-index: 4;
  border-top: 1px solid var(--lp-color-border-field, #cbd0dd);
  background: var(--lp-color-surface, #ffffff);
}

.leapfrog-line-item-grid .leapfrog-line-item-cellwrap {
  box-sizing: border-box;
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  justify-content: flex-start;
  gap: 2px;
  min-width: 0;
  height: 100%;
  padding-top: 8px;
}

.leapfrog-line-item-grid .leapfrog-line-item-cellwrap > * {
  flex: 0 0 auto;
}

.leapfrog-line-item-grid .leapfrog-line-item-row2 {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 4px;
  min-width: 0;
  height: 28px;
}

.leapfrog-line-item-grid .leapfrog-line-item-mismatch {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 13px;
  height: 13px;
  border-radius: 50%;
  background: var(--lp-color-warning, #b54708);
  color: var(--lp-color-surface, #ffffff);
  font-size: 10px;
  font-weight: 800;
  line-height: 1;
  cursor: help;
}

/* Field labels replace the header row below the boundary; the tier rides the label. */
.leapfrog-line-item-grid .leapfrog-line-item-field-label {
  display: none;
  height: 12px;
  padding-left: 13px;
  overflow: hidden;
  color: var(--lp-color-text, #31374a);
  font-size: var(--lp-font-size-label, 10px);
  font-weight: 700;
  line-height: 12px;
  white-space: nowrap;
  text-overflow: ellipsis;
  opacity: 0.7;
}

.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .leapfrog-line-item-field-label {
  display: flex;
  align-items: center;
}

.leapfrog-line-item-grid .leapfrog-line-item-field-label-warning {
  color: var(--lp-color-warning, #b54708);
  opacity: 1;
}

.leapfrog-line-item-grid .leapfrog-line-item-field-label-danger {
  color: var(--lp-color-danger, #b42318);
  opacity: 1;
}

/* The band of chips under the description spans the row from Description's left edge to the right gutter. */
.leapfrog-line-item-grid .leapfrog-line-item-chips {
  box-sizing: border-box;
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  width: var(--leapfrog-line-item-chip-strip-w, auto);
  margin-top: 4px;
  margin-inline: -4px 0;
  padding-inline: 4px 3px;
}

.leapfrog-line-item-grid .leapfrog-line-item-chips:empty {
  display: none;
}

.leapfrog-line-item-grid .leapfrog-line-item-chiprow {
  display: flex;
  gap: 0 10px;
  min-width: 0;
}

.leapfrog-line-item-grid .leapfrog-line-item-chip {
  box-sizing: border-box;
  position: relative;
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  justify-content: flex-start;
  height: 44px;
  cursor: text;
}

.leapfrog-line-item-grid .leapfrog-line-item-chip > * {
  flex: 0 0 auto;
}

/* GL fills what remains of its line: its floor is the flex basis and it grows into the slack. */
.leapfrog-line-item-grid .leapfrog-line-item-chip-fill {
  flex: 1 0 auto;
}

.leapfrog-line-item-grid .leapfrog-line-item-chip-label {
  display: flex;
  align-items: center;
  gap: 4px;
  height: 12px;
  padding-left: 13px;
  color: var(--lp-color-text, #31374a);
  font-size: var(--lp-font-size-label, 10px);
  font-weight: 700;
  line-height: 12px;
  white-space: nowrap;
  opacity: 0.7;
}

.leapfrog-line-item-grid .leapfrog-line-item-chip .leapfrog-line-item-row2 {
  height: 28px;
  margin-top: 4px;
}

/* The leading gutter: number, rollup, and below the boundary the selection box and the row menu stacked under it. */
.leapfrog-line-item-grid .leapfrog-line-item-linestack {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  height: 100%;
}

.leapfrog-line-item-grid .leapfrog-line-item-linestack > * {
  flex: 0 0 auto;
}

.leapfrog-line-item-grid .leapfrog-line-item-number {
  display: inline-flex;
  align-items: center;
  height: 44px;
  color: var(--lp-color-text, #31374a);
  font-size: 14px;
  opacity: 0.75;
}

.leapfrog-line-item-grid .leapfrog-line-item-number-warning {
  color: var(--lp-color-warning, #b54708);
  opacity: 1;
}

.leapfrog-line-item-grid .leapfrog-line-item-number-danger {
  color: var(--lp-color-danger, #b42318);
  opacity: 1;
}

.leapfrog-line-item-grid .leapfrog-line-item-select {
  width: 16px;
  height: 16px;
  margin: 0;
  accent-color: var(--lp-color-primary, #005390);
  cursor: pointer;
}

.leapfrog-line-item-grid .leapfrog-line-item-gutter-actions,
.leapfrog-line-item-grid .leapfrog-line-item-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  min-height: 40px;
  white-space: nowrap;
}

.leapfrog-line-item-grid .leapfrog-line-item-add {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--lp-radius, 6px);
  background: transparent;
  color: var(--lp-color-primary, #005390);
  font-family: var(--lp-font-family, "Nunito Sans", Arial, sans-serif);
  font-size: var(--lp-font-size-body, 13px);
  font-weight: 700;
  white-space: nowrap;
  cursor: pointer;
}

.leapfrog-line-item-grid .leapfrog-line-item-add:focus-visible {
  outline: 0;
  box-shadow: 0 0 0 var(--lp-focus-ring-width, 2px) var(--lp-focus-ring-color, #005390);
}

.leapfrog-line-item-grid .leapfrog-line-item-assistive {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}

/* Below the boundary: no header row, the cell inset moves from the cell onto the control, a full-height rule between
   the gutter and the content, and each line reads as one record. */
.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .ag-header {
  display: none;
}

/* The shell's cell padding is declared important; below the boundary the inset moves onto the control, so this must win. */
.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .ag-cell {
  padding-right: 0 !important;
  padding-left: 0 !important;
  border-left-color: transparent;
}

.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .ag-cell::before {
  content: "";
  position: absolute;
  top: 0;
  left: 0;
  width: 1px;
  height: 44px;
  background: var(--lp-color-border-field, #cbd0dd);
  pointer-events: none;
}

.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .ag-cell.ag-column-first::before {
  display: none;
}

.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .ag-cell.ag-column-first + .ag-cell::before {
  height: 100%;
}

.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .leapfrog-line-item-cellwrap {
  gap: 2px;
  padding-top: 4px;
  padding-inline: 4px;
}

.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .leapfrog-line-item-row2 {
  height: 26px;
}

.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .leapfrog-line-item-chip {
  height: 40px;
}

.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .leapfrog-line-item-chip .leapfrog-line-item-row2 {
  height: 26px;
  margin-top: 2px;
}

.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .leapfrog-line-item-chip + .leapfrog-line-item-chip::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: 2px;
  left: -6px;
  width: 1px;
  background: var(--lp-color-border-field, #cbd0dd);
}

.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .leapfrog-line-item-chips:not(:empty),
.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .leapfrog-line-item-chiprow + .leapfrog-line-item-chiprow {
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px solid var(--lp-color-border-field, #cbd0dd);
}

.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .leapfrog-line-item-linestack {
  align-items: center;
  justify-content: center;
  gap: 3px;
  padding: 4px 0;
}

.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .leapfrog-line-item-number {
  height: 18px;
  color: var(--lp-color-text, #31374a);
  font-size: 15px;
  font-weight: 700;
  opacity: 1;
}

.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .leapfrog-line-item-actions {
  align-items: flex-start;
  padding-top: 10px;
}

/* Optional native-value renderer: preserve full field targets while the visual
   value row stays compact. Consumer controls may use their own equivalent seam. */
.leapfrog-line-item-grid .leapfrog-line-item-field-target {
  position: relative;
  display: flex;
  flex: 1 1 0;
  min-width: 0;
  height: 44px;
}

.leapfrog-line-item-grid .leapfrog-line-item-field-target input {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  height: 100%;
  border: 0;
  border-radius: 0;
  padding: 0 12px;
  background: transparent;
  color: inherit;
  font: inherit;
}

.leapfrog-line-item-grid .leapfrog-line-item-field-target input:hover {
  background: var(--lp-color-hover, #f3f8fc);
}

.leapfrog-line-item-grid .leapfrog-line-item-field-target input:focus-visible {
  outline: 2px solid var(--lp-color-primary, #005390);
  outline-offset: -2px;
}

.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .leapfrog-line-item-field-target {
  height: 48px;
  transform: translateY(-7px);
}

.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .leapfrog-line-item-field-target input {
  padding-top: 12px;
}

.leapfrog-line-item-grid .leapfrog-line-item-field-target[data-chip] {
  height: 40px;
}

/* Editable controls size to the field row, not to the library's 42 px grid row: the quiet input, its focus
   ring and the select trigger all derive their height from --lp-grid-row-height. */
.leapfrog-line-item-grid .leapfrog-line-item-row2 {
  --lp-grid-row-height: 28px;
  align-items: stretch;
}
.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .leapfrog-line-item-row2 {
  --lp-grid-row-height: 26px;
}
.leapfrog-line-item-grid .leapfrog-line-item-row2 .quiet-editable-grid-cell,
.leapfrog-line-item-grid .leapfrog-line-item-row2 .quiet-editable-grid-cell-control,
.leapfrog-line-item-grid .leapfrog-line-item-row2 .quiet-editable-grid-cell-hit-area {
  min-height: 0;
  height: 100%;
}
.leapfrog-line-item-grid .leapfrog-line-item-row2 .quiet-editable-grid-cell {
  grid-template-rows: 100% auto;
}
.leapfrog-line-item-grid .leapfrog-line-item-row2 .quiet-editable-grid-cell-visual {
  margin: 0;
}
.leapfrog-line-item-grid .leapfrog-line-item-row2 .quiet-grid-cell-select-trigger {
  min-height: 0;
}

/* Every cell's content block starts at the top of the row and fills it, so labels and values line up across columns
   (AG Grid otherwise centres short blocks against the tall Description block). */
.leapfrog-line-item-grid .ag-cell {
  align-items: stretch !important;
}
.leapfrog-line-item-grid .ag-cell .ag-cell-wrapper {
  align-items: stretch;
  align-self: stretch;
  height: 100%;
}
.leapfrog-line-item-grid .ag-cell .ag-cell-value {
  display: flex;
  align-items: stretch;
  align-self: stretch;
  width: 100%;
  height: 100%;
  overflow: visible;
}
/* The arithmetic mark sits inline with the value text and keeps its circular shape. */
.leapfrog-line-item-grid .leapfrog-line-item-row2 .leapfrog-line-item-mismatch {
  flex: 0 0 13px;
  margin-left: 4px;
  vertical-align: middle;
}
/* Label, read-only value and input text share one inset so a column reads as a single edge. */
.leapfrog-line-item-grid .leapfrog-line-item-field-label,
.leapfrog-line-item-grid .leapfrog-line-item-chip-label {
  padding-left: 8px;
}
.leapfrog-line-item-grid .leapfrog-line-item-row2 > span[title] {
  padding-inline: 8px;
}

/* Leading gutter (design-system line cell): the number sits at the top, centred, with the status icon and row menu
   stacked below it. */
.leapfrog-line-item-grid .leapfrog-line-item-linestack,
.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .leapfrog-line-item-linestack {
  box-sizing: border-box;
  width: 100%;
  align-items: center;
  justify-content: flex-start;
  gap: 4px;
  padding: 8px 0 0;
}
.leapfrog-line-item-grid .leapfrog-line-item-number {
  height: 28px;
  color: var(--lp-color-text-muted, #525b75);
  font-size: 14px;
  opacity: 1;
}
.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .leapfrog-line-item-linestack {
  padding-top: 4px;
}
.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .leapfrog-line-item-number {
  height: 24px;
  color: var(--lp-color-text-muted, #525b75);
  font-size: 16px;
  font-weight: 700;
}
.leapfrog-line-item-grid .leapfrog-line-item-status {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: var(--lp-radius, 6px);
  background: transparent;
  color: var(--lp-color-warning, #b54708);
  cursor: pointer;
}
/* The host's active field (isFieldActive), for example the cell linked to a selected document box. An editable cell
   colours its own frame (the same frame the confidence stroke uses, ap-prototype); a read-only value gets a 1px
   inset stroke because it has no frame. */
.leapfrog-line-item-grid [data-field-id][data-active="true"] .quiet-editable-grid-cell-visual {
  border-color: transparent;
  outline: 1.6px solid var(--lp-color-primary, #005390);
  outline-offset: -1.6px;
}
.leapfrog-line-item-grid .leapfrog-line-item-value[data-field-id][data-active="true"] {
  border-radius: var(--lp-radius, 6px);
  outline: 1.6px solid var(--lp-color-primary, #005390);
  outline-offset: -1.6px;
}
/* Confidence mark (display-only): an editable cell colours its own frame through data-stroke; a read-only value has no
   frame, so it gets the same warning tone as a 1px inset outline. */
.leapfrog-line-item-grid .leapfrog-line-item-value[data-confidence-mark="true"] {
  border-radius: var(--lp-radius, 6px);
  outline: 1px solid var(--lp-color-warning, #b54708);
  outline-offset: -1px;
}
/* One-row table layout: the row is about 42px tall, so a stacked number (28px) plus status button (32px) was
   clipped and the Confirm button could not be seen or pressed. Lay them side by side and use a 24px button. */
.leapfrog-line-item-grid .leapfrog-line-item-linestack[data-layout="inline"],
.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .leapfrog-line-item-linestack[data-layout="inline"] {
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 2px;
  padding: 0;
}
.leapfrog-line-item-grid .leapfrog-line-item-linestack[data-layout="inline"] .leapfrog-line-item-status {
  width: 24px;
  height: 24px;
}
.leapfrog-line-item-grid .leapfrog-line-item-linestack[data-layout="inline"] .leapfrog-line-item-status-done {
  height: 24px;
}
.leapfrog-line-item-grid .leapfrog-line-item-status[aria-disabled="true"] {
  cursor: default;
}
.leapfrog-line-item-grid .leapfrog-line-item-status:not([aria-disabled="true"]):hover {
  background: var(--lp-color-hover, #f3f8fc);
}
.leapfrog-line-item-grid .leapfrog-line-item-status:focus-visible {
  outline: 2px solid var(--lp-color-primary, #005390);
  outline-offset: -2px;
}
.leapfrog-line-item-grid .leapfrog-line-item-status-done {
  height: 20px;
  color: var(--lp-color-success, #0f7b4f);
  cursor: default;
}

/* Footer (design-system line-item actions): bulk deletes as text links on the left, "Add a line" on the right. */
[data-line-item-grid] .leapfrog-line-item-footer {
  display: flex;
  align-items: stretch;
  justify-content: space-between;
  gap: 12px;
  margin: 0;
  border: 0;
  min-width: 0;
  padding: 0 12px;
  /* Transparent so a hovered or active line highlights edge to edge (0.2.34). */
  background: transparent;
}
[data-line-item-grid] .leapfrog-line-item-footer-group {
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  column-gap: 16px;
  min-width: 0;
}
[data-line-item-grid] .leapfrog-line-item-footer-action {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  margin: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--lp-color-primary, #005390);
  font-family: var(--lp-font-family, "Nunito Sans", Arial, sans-serif);
  font-size: 14px;
  font-weight: 400;
  text-decoration: underline;
  text-underline-offset: 2px;
  white-space: nowrap;
  cursor: pointer;
}
[data-line-item-grid] .leapfrog-line-item-footer-action:hover {
  text-decoration: none;
}
[data-line-item-grid] .leapfrog-line-item-footer-action:focus-visible {
  outline: 2px solid var(--lp-color-primary, #005390);
  outline-offset: -2px;
}
[data-line-item-grid] .leapfrog-line-item-footer-action:disabled {
  color: var(--lp-color-input-disabled-text, #8a94ad);
  text-decoration: none;
  cursor: default;
}
[data-line-item-grid] .leapfrog-line-item-footer-add {
  flex-shrink: 0;
  margin-left: auto;
}

/* Field wrappers and read-only values (layout lives here, not in inline styles). */
.leapfrog-line-item-grid .leapfrog-line-item-field {
  flex: 1 1 0;
  min-width: 0;
}
.leapfrog-line-item-grid .leapfrog-line-item-value {
  display: block;
  flex: 1 1 0;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  line-height: var(--lp-grid-row-height, 28px);
}
.leapfrog-line-item-grid .leapfrog-line-item-value[data-numeric="true"] {
  text-align: right;
}
.leapfrog-line-item-grid .leapfrog-line-item-value[data-removed="true"],
.leapfrog-line-item-grid .leapfrog-line-item-number[data-removed="true"] {
  text-decoration: line-through;
}

/* ap-prototype parity: values read at 14px Nunito Sans (ItemsGrid text-sm), every field the same face (SKU
   included), and a line highlights on hover so lines stay distinguishable. */
.leapfrog-line-item-grid .ag-cell,
.leapfrog-line-item-grid .leapfrog-line-item-value,
.leapfrog-line-item-grid .quiet-editable-grid-cell-control {
  font-family: var(--lp-font-family, "Nunito Sans", Arial, sans-serif);
  font-size: 14px;
}
/* ap-prototype ItemsGrid inputs are 32px tall (h-8): inset the cell frame 5px vertically in the 42px row. */
.leapfrog-line-item-grid .quiet-editable-grid-cell-visual {
  margin: 5px 4px;
}
.leapfrog-line-item-grid .ag-row.ag-row-hover:not(.ag-full-width-row),
.leapfrog-line-item-grid .ag-row:not(.ag-full-width-row):hover {
  background-color: var(--lp-color-interaction-hover, #f3f8fc);
}
.leapfrog-line-item-grid .ag-row.ag-row-hover .ag-cell,
.leapfrog-line-item-grid .ag-row:hover .ag-cell {
  background-color: transparent;
}
/* Stacked (labelled) view: each line is a record closed by a brand rule, with no outer frame, so the bar above and
   the rule under each line read as one continuous list. */
.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .lp-datagrid-container,
.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .ag-root-wrapper {
  border: 0;
  border-radius: 0;
}
/* One brand rule between items: drawn on top of every line except the first (the bar above already closes the
   list), and under the last row. A line's strip (its charges) carries no rule of its own, so it reads as part of
   its line, as in ap-prototype. !important beats the DataGrid's own row-border rule. */
.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .ag-row {
  border-top: 0 !important;
  border-bottom: 0 !important;
}
.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .ag-row:not(.ag-full-width-row):not(.ag-row-first) {
  border-top: 1px solid var(--lp-color-primary, #005390) !important;
}
.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .ag-row.ag-row-last {
  border-bottom: 1px solid var(--lp-color-primary, #005390) !important;
}

/* Reading-order record (0.2.34, plan.record): the band starts the cell (no rule above its first line), lines keep
   the labelled rule between them, and chips sit at their planned widths. */
.leapfrog-line-item-grid.leapfrog-line-item-grid-labelled .leapfrog-line-item-record > .leapfrog-line-item-chips:not(:empty) {
  margin-top: 0;
  padding-top: 0;
  border-top: 0;
  width: 100%;
}
.leapfrog-line-item-grid .leapfrog-line-item-record .leapfrog-line-item-chip {
  flex: 0 0 auto;
}

/* Row extensions (0.2.34): host indicator icons beside the line number. The number line stays one row so the gutter
   height the planner budgeted is unchanged. */
.leapfrog-line-item-grid .leapfrog-line-item-numberline {
  position: relative;
  display: inline-flex;
  align-items: center;
  max-width: 100%;
}
/* Host indicators sit between the line number and the row menu: stacked under the number in the card layout,
   beside it in the one-row table layout. A row without one has nothing there, so the number never moves. */
.leapfrog-line-item-grid .leapfrog-line-item-indicators {
  display: inline-flex;
  flex: 0 0 auto;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
}
.leapfrog-line-item-grid .leapfrog-line-item-linestack[data-layout="inline"] .leapfrog-line-item-indicators {
  flex-direction: row;
}
/* Host prefix before a value, e.g. "(-)" before Extended on a return line. */
.leapfrog-line-item-grid .leapfrog-line-item-prefix {
  flex: 0 0 auto;
  margin-right: 4px;
  color: var(--lp-color-text-muted, #525b75);
  font-weight: 700;
  white-space: nowrap;
}
.leapfrog-line-item-grid .leapfrog-line-item-field:has(> .leapfrog-line-item-prefix) {
  display: flex;
  align-items: center;
}
.leapfrog-line-item-grid .leapfrog-line-item-indicator {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  font-size: 12px;
  color: var(--lp-color-text-muted, #525b75);
}
.leapfrog-line-item-grid .leapfrog-line-item-indicator-info {
  color: var(--lp-color-primary, #005390);
}
.leapfrog-line-item-grid .leapfrog-line-item-indicator-warning {
  color: var(--lp-color-warning, #b54708);
}
.leapfrog-line-item-grid .leapfrog-line-item-indicator-danger {
  color: var(--lp-color-danger, #b42318);
}

/* Row extensions (0.2.34): the line the host marks active (e.g. linked to a document box) is tinted across the
   whole line, like the ap-prototype selected line; no gutter bar. */
.leapfrog-line-item-grid .ag-row.leapfrog-line-item-row-active,
.leapfrog-line-item-grid .ag-row.leapfrog-line-item-row-active .ag-cell {
  background-color: var(--lp-color-info-bg, #eef7fc);
}
.leapfrog-line-item-grid .leapfrog-line-item-linestack[data-active="true"] .leapfrog-line-item-number {
  color: var(--lp-color-primary, #005390);
  font-weight: 700;
  opacity: 1;
}

/* Row extensions (0.2.34): the host strip under a line, a full-width row aligned with the content after the gutter. */
.leapfrog-line-item-grid .ag-full-width-container .ag-row,
.leapfrog-line-item-grid .ag-full-width-row {
  overflow: visible;
}
.leapfrog-line-item-grid .leapfrog-line-item-strip {
  box-sizing: border-box;
  padding: 0 12px 8px 44px;
  font-size: 13px;
  color: var(--lp-color-text, #31374a);
}
`;
