/**
 * Grid-container and horizontal-scrubber CSS (design-system grid scroll contract).
 *
 * Interpolated as the first section of `DATA_GRID_STYLES`, so it renders in the grid's own
 * `<style>` (light DOM and the `<lp-data-grid>` shadow root) and never reaches
 * `DATA_GRID_POPUP_STYLES`, which starts at the Set Filter Popup marker.
 *
 * Public overridable custom properties (read with fallbacks, never declared on the container,
 * so they can be set on the grid or any ancestor):
 * - `--lp-datagrid-scrubber-pinned-bottom-offset` — unset; replaces the measured pinned-bottom clearance
 * - `--lp-datagrid-scrubber-row-clearance` — `56px` end-of-list safe area
 * - `--lp-datagrid-scrubber-radius` — `8px` pill radius
 * - `--lp-datagrid-scrubber-shadow` — `0 4px 12px rgba(49, 55, 74, 0.22)`
 * - `--lp-datagrid-scrubber-gap` — `2px` between the pill and the native scrollbar
 *
 * The `--lp-datagrid-scrubber-left`, `-width` and `-measured-*` properties are set inline at
 * runtime and are internal.
 *
 * @since 0.2.18
 */
export const DATA_GRID_SCRUBBER_STYLES = `
/* ─── Grid Container & Horizontal Scrubber (design-system alignment) ──── */

/* Port of the design-system grid scroll contract (design-system/src/ui/leapfrog-ui.css
   .ag-runtime-shell and .ag-runtime-shell-scroll-scrubber-*; AG Grid doctrine "Horizontal
   overflow"). Overflow stays in AG Grid's native horizontal viewport, which is never restyled;
   the scrubber (horizontalScrubber/DataGridHorizontalScrubber.tsx) floats 2px above it and is
   synced to it. */

/* Shell containment: wide columns never scroll the page sideways. Positioned for the scrubber,
   and isolated so its z-index (4) and the popup lift (5) stay inside the grid and never paint
   over page chrome. Zero specificity, so a consumer className rule always wins. */
:where(.lp-datagrid-container) {
  position: relative;
  isolation: isolate;
  min-width: 0;
  max-width: 100%;
  overflow-x: clip;
}

/* AG Grid's root wrapper is its own stacking context, so a popup inside it (column menu, filter
   popups, rows-per-page list, column chooser, context menu, charts, popup editors) only rises
   above the sibling scrubber when the whole root is lifted. Tooltips are popups too; they are
   excluded so a cell tooltip never pushes the scrubber behind the grid body. */
.lp-datagrid-container .ag-root-wrapper:has(.ag-popup-child:not(.ag-tooltip):not(.ag-tooltip-custom)) {
  z-index: 5;
}

/* End-of-list safe area while the scrubber shows, so the last row scrolls clear of it (40px
   target + 2px gap + 14px buffer). AG Grid 36 has one scrolling row container (pinned columns
   are cells inside its rows) with min-height: 100%; reducing that min-height by the clearance
   keeps a short grid from gaining a vertical scroll. */
.lp-datagrid-container .ag-grid-scrolling-container[data-lp-scrubber-clearance='true'] {
  box-sizing: content-box;
  min-height: calc(100% - var(--lp-datagrid-scrubber-row-clearance, 56px));
  padding-bottom: var(--lp-datagrid-scrubber-row-clearance, 56px);
}

/* The 76 x 40 drag target. Its 20px visual sits --lp-datagrid-scrubber-gap (2px) above the
   native scrollbar; the scrollbar height and anything rendered below it (pagination footer,
   status bar, border) are measured at runtime. */
.lp-datagrid-container .lp-datagrid-scrubber {
  position: absolute;
  left: var(--lp-datagrid-scrubber-left, 0px);
  bottom: calc(
    var(--lp-datagrid-scrubber-measured-bottom-inset, 0px) +
      var(--lp-datagrid-scrubber-measured-scrollbar-size, 16px) +
      var(--lp-datagrid-scrubber-pinned-bottom-offset, calc(var(--lp-datagrid-scrubber-gap, 2px) - 10px))
  );
  /* Above grid content, below the lifted root wrapper (5). */
  z-index: 4;
  display: grid;
  box-sizing: border-box;
  grid-template-columns: 18px minmax(0, 1fr) 18px;
  align-items: center;
  width: var(--lp-datagrid-scrubber-width, 76px);
  height: 40px;
  margin: 0;
  padding: 0;
  overflow: visible;
  border: 0;
  background: transparent;
  cursor: grab;
  touch-action: none;
  user-select: none;
}

/* Clear the pinned-bottom rows: the measured region height, or the consumer override. */
.lp-datagrid-container .lp-datagrid-scrubber[data-pinned-bottom='true'] {
  bottom: calc(
    var(--lp-datagrid-scrubber-measured-bottom-inset, 0px) +
      var(--lp-datagrid-scrubber-measured-scrollbar-size, 16px) +
      var(
        --lp-datagrid-scrubber-pinned-bottom-offset,
        var(--lp-datagrid-scrubber-measured-pinned-bottom-offset, 0px)
      )
  );
}

/* The scrubber belongs to the grid canvas, not to a floating management task: keep it out of
   the way while the governed Row Size panel is open. */
.lp-datagrid-container[data-floating-panel-open='true'] > .lp-datagrid-scrubber {
  visibility: hidden;
  pointer-events: none;
}

.lp-datagrid-container .lp-datagrid-scrubber__visual {
  position: absolute;
  inset-inline: 0;
  top: 50%;
  box-sizing: border-box;
  height: 20px;
  transform: translateY(-50%);
  border: 1px solid var(--lp-color-border-input, #9fa6bc);
  border-radius: var(--lp-datagrid-scrubber-radius, 8px);
  background: var(--lp-color-surface, #ffffff);
  box-shadow: var(--lp-datagrid-scrubber-shadow, 0 4px 12px rgba(49, 55, 74, 0.22));
  pointer-events: none;
}

.lp-datagrid-container .lp-datagrid-scrubber:focus-visible {
  outline: 0;
}

.lp-datagrid-container .lp-datagrid-scrubber:focus-visible .lp-datagrid-scrubber__visual {
  border-color: var(--lp-color-primary, #005390);
  box-shadow:
    0 0 0 3px var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24)),
    var(--lp-datagrid-scrubber-shadow, 0 4px 12px rgba(49, 55, 74, 0.22));
}

/* Center grip column: disabled-text color at rest, muted on hover, primary while dragging. */
.lp-datagrid-container .lp-datagrid-scrubber__handle {
  display: flex;
  box-sizing: border-box;
  min-width: 0;
  width: 100%;
  height: 100%;
  position: relative;
  z-index: 1;
  align-items: center;
  justify-content: center;
  border: 0;
  padding: 0;
  color: var(--lp-color-input-disabled-text, #8a94ad);
  background: transparent;
  pointer-events: none;
}

.lp-datagrid-container .lp-datagrid-scrubber:hover .lp-datagrid-scrubber__handle {
  color: var(--lp-color-text-muted, #525b75);
}

/* After :hover, so the dragging state wins while the pointer is over the scrubber. */
.lp-datagrid-container .lp-datagrid-scrubber[data-dragging='true'] {
  cursor: grabbing;
}

.lp-datagrid-container .lp-datagrid-scrubber[data-dragging='true'] .lp-datagrid-scrubber__handle {
  color: var(--lp-color-primary, #005390);
}

/* Inert direction cues that dim at the start / end. */
.lp-datagrid-container .lp-datagrid-scrubber__step {
  display: inline-flex;
  box-sizing: border-box;
  width: 18px;
  height: 100%;
  position: relative;
  z-index: 1;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 0;
  padding: 0;
  color: var(--lp-color-text-muted, #525b75);
  background: transparent;
  font-size: 12px;
  cursor: inherit;
  pointer-events: none;
}

.lp-datagrid-container .lp-datagrid-scrubber__step[data-disabled='true'] {
  color: var(--lp-color-input-disabled-text, #8a94ad);
}

.lp-datagrid-container .lp-datagrid-scrubber__grip {
  display: inline-flex;
  height: 10px;
  align-items: stretch;
  gap: 4px;
}

.lp-datagrid-container .lp-datagrid-scrubber__grip-bar {
  width: 2px;
  border-radius: var(--lp-radius-full, 9999px);
  background: currentColor;
}
`;
