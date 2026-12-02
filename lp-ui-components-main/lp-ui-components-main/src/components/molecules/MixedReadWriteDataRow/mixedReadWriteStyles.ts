/**
 * Styles for {@link MixedReadWriteDataRow}, transcribed from the design system runtime stylesheet
 * (ap-prototype `src/styles/convergence-ui.css`, `.mixed-rw-*` / `.minimal-rw-*`, synced from
 * `@propar-dave/ui-core`). Class names are kept identical to the DS so the two can be diffed and re-synced.
 * Token values are defined on the row (`:where(...)`, zero specificity) so the molecule renders
 * correctly without the DS token sheet; a host that defines the same custom properties higher up still wins
 * only if it targets the row, by design. Do not hand-edit individual rules: re-sync from the DS.
 *
 * @since 0.2.34
 * @internal
 */
export const MIXED_RW_STYLE_ID = 'lp-mixed-rw-styles';

export const MIXED_RW_CSS = `
:where(.mixed-rw-row, .minimal-rw-section, .minimal-rw-row-list, .minimal-rw-value-headers) {
  --color-purpose-passive: var(--lp-color-control-off, #3e465b);
  --color-text-muted: var(--lp-color-text-muted, #525b75);
  --large-data-options-max-height: 320px;
  --lf-border: var(--lp-color-border, #e3e6ed);
  --lf-control-height: 40px;
  --lf-danger: var(--lp-color-danger, #b42318);
  --lf-danger-bg: #fff1f0;
  --lf-field-border: var(--lp-color-border-field, #cbd0dd);
  --lf-hover: var(--lp-color-hover, #f3f8fc);
  --lf-input-caution-text: var(--lp-color-caution-text, #8b3700);
  --lf-input-error: var(--lp-color-input-error, #b81800);
  --lf-muted: var(--lp-color-text-muted, #525b75);
  --lf-primary: var(--lp-color-primary, #005390);
  --lf-purpose-caution: var(--lp-color-caution, #f79352);
  --lf-radio-size: 20px;
  --lf-radius: 6px;
  --lf-success: var(--lp-color-success, #0f7b4f);
  --lf-surface: var(--lp-color-surface, #ffffff);
  --lf-text: var(--lp-color-text, #31374a);
  --lf-warning: var(--lp-color-warning, #b54708);
  --lf-warning-bg: #fff7e6;
  --radius-feedback: 8px;
  --sizing-icon-helper: 11px;
  --sizing-icon-inline: 14px;
  --sizing-icon-micro: 10px;
  --sizing-icon-small: 16px;
  --spacing-card-padding: 20px;
  --spacing-scale-100: 4px;
  --spacing-scale-150: 6px;
  --spacing-scale-250: 10px;
  --spacing-section-gap: 20px;
  --typography-font-size-body: 13px;
  --typography-font-size-body-small: 12px;
  --typography-font-size-nav: 14px;
  --typography-font-size-page-title: 24px;
  --typography-font-weight-bold: 700;
  --typography-font-weight-extra-bold: 800;
  --typography-font-weight-light: 300;
  --typography-font-weight-regular: 400;
  --typography-line-height-body: 1.49;
  --typography-line-height-tight: 1.2;
}

.mixed-rw-row {
  width: 100%;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
  color: var(--lf-text);
  background: var(--lf-surface);
}

.mixed-rw-row:not(.warning):not(.danger) {
  min-height: calc(var(--lf-control-height) + 2px);
  display: grid;
  align-items: start;
  box-sizing: border-box;
  padding-top: 1px;
  padding-bottom: 1px;
}

.mixed-rw-row.warning,
.mixed-rw-row.danger {
  position: relative;
  z-index: 0;
  min-height: 69px;
  display: grid;
  grid-template-rows: minmax(var(--lf-control-height), auto) auto;
  align-items: stretch;
  box-sizing: border-box;
  /* Container stroke uses the SAME caution color as the warning text/icon/label/
     edit affordance, not the lighter caution ring. */
  border: 1px solid var(--lf-input-caution-text);
  border-radius: var(--radius-feedback, 8px);
  background: var(--lf-surface);
  overflow: visible;
}

.mixed-rw-row.danger {
  /* Match the danger text color (not the lighter error ring). */
  border-color: var(--lf-input-error);
}

.mixed-rw-row:has(.mixed-rw-label-menu),
.mixed-rw-row:has(.mixed-rw-value-select-menu) {
  z-index: 50;
}

.mixed-rw-row.with-separator:not(.warning):not(.danger) {
  border-bottom: 1px dashed var(--lf-field-border);
}

.mixed-rw-row-content {
  position: relative;
  z-index: 2;
  width: 100%;
  display: grid;
  grid-template-columns: 122px minmax(0, 1fr);
  align-items: center;
  column-gap: 1px;
  min-height: var(--lf-control-height);
}

.mixed-rw-input-area {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: center;
  column-gap: var(--spacing-scale-250);
  min-height: var(--lf-control-height);
  padding: 0 var(--spacing-scale-150) 0 var(--spacing-scale-250);
  border-radius: var(--lf-radius);
  transition:
    background-color 120ms ease,
    box-shadow 120ms ease;
}

.mixed-rw-row-content.multi-value {
  grid-template-columns: 122px minmax(0, 1fr);
}

/* Multi-value rows reserve a trailing 24px row-action gutter so the value
   columns align across read-only and editable rows alike — the gutter holds the
   pencil / chevron affordance when a row has one and stays empty otherwise.
   Without it, read-only rows fill the full width and their values overshoot the
   editable rows' values (which give up 24px to the action) by one gutter. */
.mixed-rw-input-area.multi-value {
  grid-template-columns: repeat(
      var(--mixed-rw-value-count),
      minmax(64px, 1fr)
    ) 24px;
}

.mixed-rw-row.has-indicator .mixed-rw-input-area {
  grid-template-columns: 14px minmax(0, 1fr);
}

.mixed-rw-row.has-row-action .mixed-rw-input-area {
  grid-template-columns: minmax(0, 1fr) 24px;
}

.mixed-rw-row.has-indicator.has-row-action .mixed-rw-input-area {
  grid-template-columns: 14px minmax(0, 1fr) 24px;
}

.mixed-rw-row.has-indicator .mixed-rw-input-area.multi-value {
  grid-template-columns: 14px repeat(
      var(--mixed-rw-value-count),
      minmax(64px, 1fr)
    ) 24px;
}

.mixed-rw-row.has-row-action .mixed-rw-input-area.multi-value {
  grid-template-columns: repeat(
      var(--mixed-rw-value-count),
      minmax(64px, 1fr)
    ) 24px;
}

.mixed-rw-row.has-indicator.has-row-action .mixed-rw-input-area.multi-value {
  grid-template-columns: 14px repeat(
      var(--mixed-rw-value-count),
      minmax(64px, 1fr)
    ) 24px;
}

.mixed-rw-row.has-editable-control .mixed-rw-input-area {
  cursor: text;
}

.mixed-rw-row.has-value-action .mixed-rw-input-area {
  cursor: pointer;
}

.mixed-rw-row.has-editable-control .mixed-rw-input-area:hover,
.mixed-rw-row.has-value-action .mixed-rw-input-area:hover,
.mixed-rw-row.has-editable-control.hover-preview .mixed-rw-input-area,
.mixed-rw-row.has-value-action.hover-preview .mixed-rw-input-area {
  background: var(--lf-hover);
}

.mixed-rw-row.has-editable-control .mixed-rw-input-area:focus-within,
.mixed-rw-row.focus-preview .mixed-rw-input-area {
  background: var(--lf-surface);
  box-shadow: inset 0 0 0 1px var(--lf-field-border);
}

.mixed-rw-label-cell {
  position: relative;
  min-width: 0;
  min-height: var(--lf-control-height);
  display: flex;
  align-items: center;
  padding: 0 0 0 var(--spacing-scale-250);
}

.mixed-rw-label,
.mixed-rw-label-button {
  min-width: 0;
  color: var(--lf-text);
  font-size: var(--typography-font-size-body-small);
  font-weight: var(--typography-font-weight-bold);
  line-height: 1.49;
  text-align: left;
}

.mixed-rw-label-button {
  position: relative;
  max-width: calc(100% + var(--spacing-scale-250));
  height: var(--lf-control-height);
  min-height: var(--lf-control-height);
  display: inline-flex;
  align-items: center;
  justify-content: flex-start;
  gap: var(--spacing-scale-250);
  border: 0;
  border-radius: var(--lf-radius);
  margin-left: calc(var(--spacing-scale-250) * -1);
  padding: 0 var(--spacing-scale-250);
  background: transparent;
  color: var(--lf-text);
  cursor: pointer;
  white-space: nowrap;
}

.mixed-rw-label-button > span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.mixed-rw-label-button:hover,
.mixed-rw-label-button:focus-visible,
.mixed-rw-row.label-hover-preview .mixed-rw-label-button {
  background: var(--lf-hover);
  color: var(--lf-primary);
  outline: 0;
}

.mixed-rw-label-button:focus-visible {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.mixed-rw-label-button .fa-icon {
  color: var(--lf-primary);
  font-size: var(--sizing-icon-inline);
}

.mixed-rw-row.label-placeholder .mixed-rw-label,
.mixed-rw-row.label-placeholder .mixed-rw-label-button {
  color: var(--color-text-muted);
  font-size: var(--typography-font-size-body);
  font-weight: var(--typography-font-weight-light);
  line-height: var(--typography-line-height-tight);
}

.mixed-rw-label-menu {
  z-index: 80;
  top: calc(100% + 4px);
  min-width: 180px;
}

.mixed-rw-label-menu .popover-dropdown-item {
  min-height: 32px;
}

.mixed-rw-input-area.has-value-select {
  position: relative;
}

.mixed-rw-value-select-menu {
  z-index: 80;
  top: calc(100% + 2px);
  left: 0;
  right: 0;
  width: 100%;
  min-width: 100%;
}

.mixed-rw-value-select-menu .large-data-options-with-scroll {
  max-height: var(--large-data-options-max-height, 420px);
}

.mixed-rw-value-select-menu .large-data-options {
  max-height: var(--large-data-options-max-height, 420px);
}

.mixed-rw-value-select-menu
  .large-data-options-with-scroll.has-more-options
  .large-data-options {
  max-height: var(--large-data-options-max-height, 420px);
}

.mixed-rw-label-menu-indicator {
  width: var(--lf-radio-size);
  min-width: var(--lf-radio-size);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.mixed-rw-indicator-slot,
.mixed-rw-action-slot {
  width: 14px;
  min-width: 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.mixed-rw-action-slot {
  width: 24px;
  min-width: 24px;
}

.mixed-rw-row:not(.has-indicator) .mixed-rw-indicator-slot,
.mixed-rw-row:not(.has-row-action) .mixed-rw-action-slot {
  display: none;
}

.mixed-rw-indicator {
  color: var(--lf-primary);
  font-size: var(--sizing-icon-inline);
}

.mixed-rw-indicator.success {
  color: var(--lf-success);
}

.mixed-rw-indicator.warning {
  color: var(--lf-purpose-caution);
}

.mixed-rw-indicator.danger {
  color: var(--lf-input-error);
}

.mixed-rw-values {
  display: contents;
}

.mixed-rw-value {
  min-width: 0;
  color: var(--lf-text);
  font-size: var(--typography-font-size-nav);
  font-weight: var(--typography-font-weight-regular);
  line-height: 1.2;
}

.mixed-rw-value.numeric {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.mixed-rw-value.placeholder {
  color: var(--color-purpose-passive);
  font-weight: var(--typography-font-weight-light);
}

.mixed-rw-value.emphasis {
  color: var(--lf-primary);
  font-weight: var(--typography-font-weight-extra-bold);
}

.mixed-rw-input {
  width: 100%;
  min-width: 0;
  height: calc(var(--lf-control-height) - 8px);
  border: 0;
  border-radius: var(--lf-radius);
  padding: 0;
  margin: 0;
  appearance: none;
  background: transparent;
  color: inherit;
  outline: 0;
  text-overflow: ellipsis;
}

.mixed-rw-input::placeholder {
  color: var(--color-purpose-passive);
  opacity: 1;
}

.mixed-rw-input.placeholder:not(:placeholder-shown) {
  color: var(--lf-text);
  font-weight: var(--typography-font-weight-regular);
}

a.mixed-rw-value {
  color: var(--lf-primary);
  font-weight: var(--typography-font-weight-bold);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.mixed-rw-edit-action {
  width: 24px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: var(--lf-radius);
  padding: 0;
  color: var(--lf-primary);
  background: transparent;
  cursor: pointer;
}

.mixed-rw-edit-action .fa-icon {
  font-size: var(--sizing-icon-micro);
}

.mixed-rw-edit-action.value-action .fa-icon {
  font-size: var(--sizing-icon-inline);
}

.mixed-rw-edit-action:hover {
  background: var(--lf-hover);
}

.mixed-rw-edit-action:focus-visible {
  background: var(--lf-hover);
  outline: 0;
}

.mixed-rw-message {
  display: flex;
  align-items: center;
  gap: var(--spacing-scale-100);
  min-height: var(--sizing-icon-small);
  margin: 0;
  padding: var(--spacing-scale-100) var(--spacing-scale-250);
  color: var(--lf-input-caution-text);
  font-size: var(--typography-font-size-body);
  font-weight: var(--typography-font-weight-regular);
  line-height: var(--sizing-icon-small);
  background: var(--lf-warning-bg);
}

.mixed-rw-message.warning {
  background: var(--lf-warning-bg);
}

.mixed-rw-message.danger {
  color: var(--lf-input-error);
  background: var(--lf-danger-bg);
}
.mixed-rw-message.info {
  color: var(--lf-muted);
  background: var(--lf-surface);
  border-bottom: 1px solid var(--lf-border);
}

.mixed-rw-row.warning .mixed-rw-message,
.mixed-rw-row.danger .mixed-rw-message {
  border-radius: 0 0 calc(var(--radius-feedback, 8px) - 1px)
    calc(var(--radius-feedback, 8px) - 1px);
}

.mixed-rw-message .fa-icon {
  width: var(--sizing-icon-small);
  font-size: var(--sizing-icon-helper);
}

.mixed-rw-row.warning .mixed-rw-label,
.mixed-rw-row.warning .mixed-rw-label-button,
.mixed-rw-row.warning .mixed-rw-label-button .fa-icon,
.mixed-rw-row.warning .mixed-rw-edit-action,
.mixed-rw-row.warning .mixed-rw-indicator {
  color: var(--lf-input-caution-text);
}

.mixed-rw-row.danger .mixed-rw-label,
.mixed-rw-row.danger .mixed-rw-label-button,
.mixed-rw-row.danger .mixed-rw-label-button .fa-icon,
.mixed-rw-row.danger .mixed-rw-edit-action,
.mixed-rw-row.danger .mixed-rw-indicator {
  color: var(--lf-input-error);
}

.minimal-rw-presentation {
  width: 100%;
  display: grid;
  gap: var(--spacing-section-gap);
  border: 0;
  border-radius: 0;
  background: transparent;
  padding: 0;
}

.minimal-rw-presentation.is-framed {
  border: 1px solid var(--lf-border);
  border-radius: var(--lf-radius);
  background: var(--lf-surface);
  padding: var(--spacing-card-padding);
}

.minimal-rw-header {
  display: grid;
  gap: var(--spacing-scale-100);
}

.minimal-rw-header h2 {
  margin: 0;
  color: var(--lf-primary);
  font-size: var(--typography-font-size-page-title);
  font-weight: var(--typography-font-weight-extra-bold);
  line-height: var(--typography-line-height-tight);
}

.minimal-rw-header p {
  max-width: 760px;
  margin: 0;
  color: var(--lf-muted);
  font-size: var(--typography-font-size-body);
  line-height: var(--typography-line-height-body);
}

/* Narrow viewports (DS media block). */
@media (max-width: 760px) {

  .mixed-rw-row-content,
  .mixed-rw-row-content.multi-value {
    grid-template-columns: 110px minmax(0, 1fr);
  }

  .mixed-rw-input-area,
  .mixed-rw-input-area.multi-value {
    grid-template-columns: minmax(0, 1fr);
  }

  .mixed-rw-input-area.multi-value .mixed-rw-values,
  .minimal-rw-value-header-group {
    grid-template-columns: repeat(
      var(--mixed-rw-value-count),
      minmax(56px, 1fr)
    );
  }
}
`;
