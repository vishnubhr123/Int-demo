import { describe, it, expect, vi } from 'vitest';
import type { PostProcessPopupParams } from 'ag-grid-community';
import { gateFilterApplyButton } from './columnMenu';

/**
 * Builds a fake filter popup with a native Apply button plus a fake grid API
 * whose applied / draft (unapplied) models the test controls.
 */
function setup(filter: string, initialApplied: unknown) {
  const ePopup = document.createElement('div');
  ePopup.className = 'ag-filter-menu';
  const panel = document.createElement('div');
  panel.className = 'ag-filter-apply-panel';
  const clear = document.createElement('button');
  clear.setAttribute('data-ref', 'clearFilterButton');
  const apply = document.createElement('button');
  apply.className = 'ag-filter-apply-panel-apply-button';
  panel.append(clear, apply);
  // One Month / Day / Year style input, used by the date-filter cases.
  const dateRoot = document.createElement('div');
  dateRoot.className = 'lp-compact-date';
  const dateInput = document.createElement('input');
  dateRoot.append(dateInput);
  ePopup.append(dateRoot, panel);
  document.body.append(ePopup);

  let applied = initialApplied;
  let draft: unknown = initialApplied;
  const listeners = new Map<string, () => void>();
  const column = { getColDef: () => ({ filter }) };
  // Stand-in for AG Grid's operator dropdown on the filter instance (`eTypes`).
  let operatorValue: unknown = 'equals';
  const operator = {
    getValue: () => operatorValue,
    setValue: vi.fn((value: unknown) => {
      operatorValue = value;
    }),
  };
  const api = {
    isDestroyed: () => false,
    // Like AG Grid: removing the model also resets the operator to Single Day.
    setColumnFilterModel: vi.fn((_col: unknown, model: unknown) => {
      applied = model;
      operatorValue = 'equals';
      return Promise.resolve();
    }),
    onFilterChanged: vi.fn(),
    getColumnFilterInstance: () => Promise.resolve({ eTypes: [operator] }),
    getColumnFilterModel: (_col: unknown, unapplied?: boolean) => (unapplied ? draft : applied),
    addEventListener: (name: string, fn: () => void) => listeners.set(name, fn),
    removeEventListener: (name: string) => listeners.delete(name),
  };
  gateFilterApplyButton({ ePopup, api, column } as unknown as PostProcessPopupParams);
  const changeDraft = (next: unknown) => {
    draft = next;
    listeners.get('filterUiChanged')?.();
  };
  const changeApplied = (next: unknown) => {
    applied = next;
    listeners.get('filterChanged')?.();
  };
  /** Changes the draft WITHOUT firing a grid event (AG Grid's Clear with an Apply button). */
  const resetDraftSilently = (next: unknown) => {
    draft = next;
  };
  /** Mimics AG Grid's Clear: reset to the default operator (Single Day) after our capture listener. */
  const resetOperatorOnClear = () => {
    const reset = () => {
      operatorValue = 'equals';
    };
    clear.addEventListener('click', reset);
    clear.addEventListener('keydown', reset);
  };
  return {
    api,
    apply,
    clear,
    dateInput,
    operator,
    changeDraft,
    changeApplied,
    resetDraftSilently,
    resetOperatorOnClear,
  };
}

const day = { filterType: 'date', type: 'equals', dateFrom: '2024-05-07 00:00:00' };

describe('gateFilterApplyButton', () => {
  it('disables Apply on an untouched date filter and for an incomplete draft', async () => {
    const { apply, changeDraft } = setup('agDateColumnFilter', null);
    await vi.waitFor(() => expect(apply.disabled).toBe(true));
    changeDraft(null);
    expect(apply.disabled).toBe(true);
  });

  it('enables Apply once a complete date differs from the applied model', async () => {
    const { apply, changeDraft } = setup('agDateColumnFilter', null);
    changeDraft(day);
    expect(apply.disabled).toBe(false);
  });

  it('requires both dates for a Date Range', () => {
    const { apply, changeDraft } = setup('agDateColumnFilter', null);
    changeDraft({ filterType: 'date', type: 'inRange', dateFrom: '2024-05-07 00:00:00', dateTo: null });
    expect(apply.disabled).toBe(true);
    changeDraft({ filterType: 'date', type: 'inRange', dateFrom: '2024-05-07 00:00:00', dateTo: '2024-05-09 00:00:00' });
    expect(apply.disabled).toBe(false);
  });

  it('disables Apply when a date is changed back to the applied value, or left partly entered', () => {
    const { apply, changeDraft, dateInput } = setup('agDateColumnFilter', day);
    dateInput.value = '8';
    changeDraft({ ...day, dateFrom: '2024-05-08 00:00:00' });
    expect(apply.disabled).toBe(false);
    changeDraft(day);
    expect(apply.disabled).toBe(true);
    // A field still holds text but the date is incomplete (model is null).
    changeDraft(null);
    expect(apply.disabled).toBe(true);
  });

  it('disables Apply for an unchanged set filter regardless of value order, enables on change', () => {
    const { apply, changeDraft } = setup('agSetColumnFilter', { filterType: 'set', values: ['a', 'b'] });
    changeDraft({ filterType: 'set', values: ['b', 'a'] });
    expect(apply.disabled).toBe(true);
    changeDraft({ filterType: 'set', values: ['a'] });
    expect(apply.disabled).toBe(false);
  });

  it('lets a set filter apply an emptied selection when a filter was previously applied', () => {
    const { apply, changeDraft } = setup('agSetColumnFilter', { filterType: 'set', values: ['a'] });
    changeDraft(null);
    expect(apply.disabled).toBe(false);
  });

  it('disables Clear when nothing is applied and the draft is empty, enables it otherwise', () => {
    const { clear, changeDraft, changeApplied } = setup('agTextColumnFilter', null);
    changeDraft(null);
    expect(clear.disabled).toBe(true);
    changeDraft({ filterType: 'text', type: 'contains', filter: 'abc' });
    expect(clear.disabled).toBe(false);
    changeDraft(null);
    expect(clear.disabled).toBe(true);
    // A filter is applied but the input was emptied: nothing left to clear in the popup.
    changeApplied({ filterType: 'text', type: 'contains', filter: 'abc' });
    expect(clear.disabled).toBe(true);
  });

  it('disables Clear once every applied set value is unchecked, while Apply stays enabled', () => {
    const { apply, clear, changeDraft } = setup('agSetColumnFilter', { filterType: 'set', values: ['Babloo'] });
    expect(clear.disabled).toBe(false);
    changeDraft(null);
    expect(clear.disabled).toBe(true);
    expect(apply.disabled).toBe(false);
    changeDraft({ filterType: 'set', values: [] });
    expect(clear.disabled).toBe(true);
    changeDraft({ filterType: 'set', values: ['Babloo'] });
    expect(clear.disabled).toBe(false);
  });

  it('keeps Clear enabled for a partly entered date, and Apply disabled while it is incomplete', () => {
    const { apply, clear, changeDraft, dateInput } = setup('agDateColumnFilter', day);
    dateInput.value = 'May'; // Month typed, Day / Year still empty
    changeDraft(null);
    expect(apply.disabled).toBe(true);
    expect(clear.disabled).toBe(false);
  });

  it('disables Clear and lets Apply remove an applied date once every date field is empty', () => {
    const { apply, clear, changeDraft, dateInput } = setup('agDateColumnFilter', day);
    dateInput.value = '';
    changeDraft(null);
    expect(clear.disabled).toBe(true);
    expect(apply.disabled).toBe(false);
  });

  it('replaces its listeners when the same popup is processed again', () => {
    const ePopup = document.createElement('div');
    ePopup.className = 'ag-filter-menu';
    document.body.append(ePopup);
    const api = {
      isDestroyed: () => false,
      getColumnFilterModel: () => null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    const params = {
      ePopup,
      api,
      column: { getColDef: () => ({ filter: 'agSetColumnFilter' }) },
    } as unknown as PostProcessPopupParams;

    gateFilterApplyButton(params);
    expect(api.addEventListener).toHaveBeenCalledTimes(2);
    expect(api.removeEventListener).not.toHaveBeenCalled();

    gateFilterApplyButton(params);
    // The first wiring is torn down before the second is added.
    expect(api.removeEventListener).toHaveBeenCalledTimes(2);
    expect(api.addEventListener).toHaveBeenCalledTimes(4);
    ePopup.remove();
  });

  it('keeps Date Range selected when Clear is clicked', async () => {
    const { clear, operator, resetOperatorOnClear } = setup('agDateColumnFilter', null);
    await Promise.resolve(); // let the filter instance resolve
    operator.setValue('inRange');
    operator.setValue.mockClear();
    resetOperatorOnClear();
    clear.disabled = false;
    clear.click();
    expect(operator.getValue()).toBe('equals'); // AG Grid reset it
    await vi.waitFor(() => expect(operator.getValue()).toBe('inRange'));
    expect(operator.setValue).toHaveBeenCalledWith('inRange');
  });

  it('removes an applied date filter on Clear right away and keeps Date Range selected', async () => {
    const range = { filterType: 'date', type: 'inRange', dateFrom: '2026-11-12 00:00:00', dateTo: '2026-11-19 00:00:00' };
    const { api, clear, operator, resetOperatorOnClear } = setup('agDateColumnFilter', range);
    await Promise.resolve();
    operator.setValue('inRange');
    resetOperatorOnClear();
    clear.disabled = false;
    clear.click();
    await vi.waitFor(() => expect(api.onFilterChanged).toHaveBeenCalledTimes(1));
    expect(api.onFilterChanged).toHaveBeenCalledWith('columnFilter');
    expect(api.setColumnFilterModel).toHaveBeenCalledWith(expect.anything(), null);
    expect(operator.getValue()).toBe('inRange');
  });

  it('does not re-filter on Clear when no date filter is applied', async () => {
    const { api, clear, operator, resetOperatorOnClear } = setup('agDateColumnFilter', null);
    await Promise.resolve();
    operator.setValue('inRange');
    resetOperatorOnClear();
    clear.disabled = false;
    clear.click();
    await vi.waitFor(() => expect(operator.getValue()).toBe('inRange'));
    expect(api.setColumnFilterModel).not.toHaveBeenCalled();
    expect(api.onFilterChanged).not.toHaveBeenCalled();
  });

  it('keeps Date Range selected when Clear is activated with Enter', async () => {
    const { clear, operator, resetOperatorOnClear } = setup('agDateColumnFilter', null);
    await Promise.resolve();
    operator.setValue('inRange');
    resetOperatorOnClear();
    clear.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await vi.waitFor(() => expect(operator.getValue()).toBe('inRange'));
  });

  it('does not touch the operator for clicks outside Clear, or for non-date filters', async () => {
    const date = setup('agDateColumnFilter', null);
    await Promise.resolve();
    date.operator.setValue('inRange');
    date.operator.setValue.mockClear();
    date.apply.click();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(date.operator.setValue).not.toHaveBeenCalled();

    const set = setup('agSetColumnFilter', null);
    set.resetOperatorOnClear();
    set.clear.disabled = false;
    set.clear.click();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(set.operator.setValue).not.toHaveBeenCalled();
  });

  it('disables Clear after Clear is clicked, which fires no grid event', async () => {
    const { clear, apply, resetDraftSilently } = setup('agSetColumnFilter', { filterType: 'set', values: ['Babloo'] });
    await vi.waitFor(() => expect(clear.disabled).toBe(false));
    clear.disabled = false;
    // AG Grid's Clear (with an Apply button) only resets the draft, with no event.
    clear.addEventListener('click', () => resetDraftSilently(null));
    clear.click();
    await vi.waitFor(() => expect(clear.disabled).toBe(true));
    expect(apply.disabled).toBe(false);
  });

  it('treats an empty set selection as nothing to clear', () => {
    const { clear, changeDraft } = setup('agSetColumnFilter', null);
    changeDraft({ filterType: 'set', values: [] });
    expect(clear.disabled).toBe(true);
    changeDraft({ filterType: 'set', values: ['a'] });
    expect(clear.disabled).toBe(false);
  });
});
