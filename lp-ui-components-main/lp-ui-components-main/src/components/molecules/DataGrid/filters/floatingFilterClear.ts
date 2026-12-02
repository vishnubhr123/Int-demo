import type { ColumnMenuVisibleChangedEvent, GridApi } from 'ag-grid-community';

/**
 * Floating-filter clear control for the LP DataGrid.
 *
 * Ported from the design-system floating-filter clear behavior
 * (`design-system/src/ui/grid/leapfrog-ag-grid.tsx`, `ensureFloatingFilterClearButton`
 * and `setupLeapfrogFloatingFilters`). Only the clear control is ported: placeholders
 * and labels stay owned by the column definitions (`filterPlaceholder`).
 *
 * While a floating-filter input has a value, a quiet "x" button replaces the
 * filter-menu (funnel) button at the right of the cell. Clicking it empties the
 * input through the native value setter and an `input` event, so AG Grid's own
 * floating filter updates the filter model exactly as if the user had deleted
 * the text. AG Grid keeps full ownership of the filter model.
 *
 * @since 0.2.14
 */

/** Class on the injected clear button. */
export const LP_FILTER_CLEAR_CLASS = 'lp-datagrid-filter-clear';

/** Attribute set on a floating-filter cell while its filter popup is open. */
const POPUP_OPEN_ATTR = 'data-lp-filter-popup-open';

/** Menu keys that open a column's filter popup from the header or floating filter. */
const FILTER_POPUP_KEYS = new Set(['floatingFilter', 'columnFilter', 'filterMenuTab']);

type ClearBinding = {
  input: HTMLInputElement;
  sync: () => void;
  cleanup: () => void;
};

const bindingByCell = new WeakMap<HTMLElement, ClearBinding>();

/** Sets an input's value so React / AG Grid listeners observe the change. */
function setNativeInputValue(input: HTMLInputElement, value: string): void {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  descriptor?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Picks the editable input of a floating-filter cell (text, number or date). */
function findFloatingFilterInput(cell: HTMLElement): HTMLInputElement | undefined {
  const inputs = Array.from(cell.querySelectorAll<HTMLInputElement>('input'));
  return (
    inputs.find((input) => input.type === 'date') ??
    inputs.find((input) => input.type === 'number') ??
    inputs.find((input) => input.type === 'text' || input.type === '') ??
    inputs[0]
  );
}

/**
 * Clears a column's filter through the grid API so every condition is removed,
 * not just the text the user can see. A single-condition text filter and a
 * combined AND/OR filter both round-trip to `null`; emptying the visible input
 * alone would leave the second condition of a combined model in place, AG Grid
 * would re-populate the input with the remaining summary, and the funnel would
 * stay hidden behind a filter the user can no longer reach. Returns false when
 * no API is available so the caller can fall back to emptying the input.
 */
function clearColumnFilterViaApi<TData>(
  api: GridApi<TData> | null | undefined,
  colId: string | null,
): boolean {
  if (!api || api.isDestroyed() || !colId) return false;
  void api.setColumnFilterModel(colId, null).then(() => {
    if (!api.isDestroyed()) api.onFilterChanged();
  });
  return true;
}

function ensureClearButton<TData>(
  cell: HTMLElement,
  input: HTMLInputElement,
  api?: GridApi<TData> | null,
): void {
  const existingButton = cell.querySelector<HTMLButtonElement>(`.${LP_FILTER_CLEAR_CLASS}`);
  const existingBinding = bindingByCell.get(cell);
  if (existingButton && existingBinding?.input === input) {
    existingBinding.sync();
    return;
  }

  // The input was replaced (column rebuilt): drop the stale binding first.
  existingBinding?.cleanup();
  existingButton?.remove();

  const button = cell.ownerDocument.createElement('button');
  button.type = 'button';
  button.className = LP_FILTER_CLEAR_CLASS;
  button.setAttribute('aria-label', 'Clear column filter');
  // Keyboard users clear with the input's own select-all + delete; keeping the
  // button out of the tab order preserves the header row's arrow-key navigation.
  button.tabIndex = -1;
  const icon = cell.ownerDocument.createElement('span');
  icon.className = `${LP_FILTER_CLEAR_CLASS}__icon`;
  icon.setAttribute('aria-hidden', 'true');
  button.appendChild(icon);

  const sync = () => {
    const showClear = input.value.length > 0 && !cell.hasAttribute(POPUP_OPEN_ATTR);
    button.hidden = !showClear;
    // The funnel and the clear control share one slot at the right of the cell.
    const filterMenuButton = cell.querySelector<HTMLElement>('.ag-floating-filter-button');
    if (filterMenuButton) filterMenuButton.style.display = showClear ? 'none' : '';
  };
  // Keep focus in the input so the user can type straight away after clearing.
  const preventInputBlur = (event: MouseEvent) => event.preventDefault();
  const clearFilter = (event: MouseEvent) => {
    event.stopPropagation();
    // Clear the whole column filter model (removes every condition of a combined
    // AND/OR filter), then empty the visible input for immediate feedback. When
    // no grid API is available, emptying the input is the only clear available.
    clearColumnFilterViaApi(api, cell.getAttribute('col-id'));
    setNativeInputValue(input, '');
    input.focus();
    sync();
  };

  input.addEventListener('input', sync);
  button.addEventListener('mousedown', preventInputBlur);
  button.addEventListener('click', clearFilter);
  cell.appendChild(button);
  sync();

  bindingByCell.set(cell, {
    input,
    sync,
    cleanup: () => {
      input.removeEventListener('input', sync);
      button.removeEventListener('mousedown', preventInputBlur);
      button.removeEventListener('click', clearFilter);
      button.remove();
      const filterMenuButton = cell.querySelector<HTMLElement>('.ag-floating-filter-button');
      if (filterMenuButton) filterMenuButton.style.display = '';
    },
  });
}

/**
 * Adds the clear control to every floating-filter cell under `root`, keeps it in
 * sync as columns and filters change, and returns a teardown function.
 *
 * `root` should be the grid's own container so nested or sibling grids are never
 * touched. Pass the grid API to resync when the filter model changes outside the
 * input (popup Clear, reset view, `setFilterModel`) and to keep the funnel visible
 * while that column's filter popup is open.
 *
 * Read-only floating filters (set, tree, toggle, single-select) render no text
 * input and are skipped.
 *
 * @since 0.2.14
 */
export function setupFloatingFilterClear<TData = unknown>(
  root: HTMLElement | null,
  api?: GridApi<TData> | null,
): () => void {
  if (!root) return () => {};

  const patchedCells = new Set<HTMLElement>();

  const apply = () => {
    root.querySelectorAll<HTMLElement>('.ag-floating-filter').forEach((cell) => {
      const input = findFloatingFilterInput(cell);
      if (!input || input.readOnly || input.disabled) return;
      patchedCells.add(cell);
      ensureClearButton(cell, input, api);
    });
  };

  const syncAll = () => {
    patchedCells.forEach((cell) => bindingByCell.get(cell)?.sync());
  };

  // AG Grid writes the floating input value after the model changes, so resync
  // on the next frame as well as immediately.
  let syncRaf: number | null = null;
  const onFilterChanged = () => {
    syncAll();
    if (syncRaf !== null) cancelAnimationFrame(syncRaf);
    syncRaf = requestAnimationFrame(() => {
      syncRaf = null;
      syncAll();
    });
  };

  // Keep the funnel (the popup's anchor) visible while that column's popup is open.
  const onColumnMenuVisibleChanged = (event: ColumnMenuVisibleChangedEvent<TData>) => {
    if (!FILTER_POPUP_KEYS.has(event.key)) return;
    const colId = event.column?.getColId();
    root.querySelectorAll<HTMLElement>('.ag-floating-filter').forEach((cell) => {
      if (colId && cell.getAttribute('col-id') !== colId) return;
      cell.toggleAttribute(POPUP_OPEN_ATTR, event.visible);
      bindingByCell.get(cell)?.sync();
    });
  };

  apply();
  const applyRaf = requestAnimationFrame(apply);
  const observer = new MutationObserver(apply);
  observer.observe(root, { childList: true, subtree: true });
  api?.addEventListener('filterChanged', onFilterChanged);
  api?.addEventListener('columnMenuVisibleChanged', onColumnMenuVisibleChanged);

  return () => {
    cancelAnimationFrame(applyRaf);
    if (syncRaf !== null) cancelAnimationFrame(syncRaf);
    observer.disconnect();
    if (api && !api.isDestroyed()) {
      api.removeEventListener('filterChanged', onFilterChanged);
      api.removeEventListener('columnMenuVisibleChanged', onColumnMenuVisibleChanged);
    }
    patchedCells.forEach((cell) => {
      bindingByCell.get(cell)?.cleanup();
      bindingByCell.delete(cell);
      cell.removeAttribute(POPUP_OPEN_ATTR);
    });
    patchedCells.clear();
  };
}
