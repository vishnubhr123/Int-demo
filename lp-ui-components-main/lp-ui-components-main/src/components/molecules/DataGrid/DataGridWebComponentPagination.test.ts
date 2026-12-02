import { describe, it, expect, vi, afterEach } from 'vitest';
import { waitFor, fireEvent } from '@testing-library/react';
import type { PostProcessPopupParams } from 'ag-grid-community';
import { registerDataGridElement, type LPDataGridElement } from './DataGridWebComponent';
import type { DataGridProps, LPColDef } from './types';
import {
  LP_PAGE_SIZE_LIST_CLASS,
  LP_PAGINATION_RANGE_PREFIX_VAR,
  LP_PAGINATION_PAGE_DIVIDER_VAR,
} from './paginationFooter';

registerDataGridElement();

/** Generous timeout: grid creation is slow when the whole suite runs. */
const WAIT = { timeout: 10_000 };

interface Row {
  id: number;
}
// The element is untyped (`DataGridProps<unknown>`), the same widening the WC stories use.
const columnDefs = [{ field: 'id', headerName: 'ID' }] as LPColDef<Row>[] as LPColDef<unknown>[];
const rowData = Array.from({ length: 122 }, (_, i) => ({ id: i + 1 }));
const PAGINATION = { pagination: true, paginationPageSize: 50, paginationPageSizeSelector: [25, 50, 100] };

function mount(config: Partial<DataGridProps<unknown>>): LPDataGridElement {
  const el = document.createElement('lp-data-grid') as LPDataGridElement;
  document.body.appendChild(el);
  el.config = { rowData, columnDefs, height: 300, ...config, gridOptions: { ...PAGINATION, ...config.gridOptions } };
  return el;
}

const shadow = (el: LPDataGridElement) => el.shadowRoot!;
const shadowContainer = (el: LPDataGridElement) => shadow(el).querySelector<HTMLElement>('.lp-datagrid-container')!;

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('<lp-data-grid> pagination footer', () => {
  it('renders the design-system footer defaults inside the shadow root', async () => {
    const el = mount({});

    await waitFor(() => expect(shadow(el).querySelector('.ag-paging-panel-content')?.children).toHaveLength(3), WAIT);

    const content = shadow(el).querySelector('.ag-paging-panel-content')!;
    expect(content.firstElementChild?.classList.contains('ag-paging-row-summary-panel')).toBe(true);
    expect(shadow(el).querySelector('.ag-paging-page-size .ag-picker-field-wrapper')?.getAttribute('aria-label')).toBe(
      'Rows per page',
    );
    // The footer CSS ships in the shadow root's own <style>; only popup CSS goes to <head>.
    const shadowCss = [...shadow(el).querySelectorAll('style')].map((style) => style.textContent).join('\n');
    expect(shadowCss).toContain('.ag-paging-row-summary-content::before');
    const headCss = document.getElementById('lp-datagrid-popup-styles')?.textContent ?? '';
    expect(headCss).toContain(`.${LP_PAGE_SIZE_LIST_CLASS}`);
    expect(headCss).not.toContain('.ag-paging-panel-content');
  });

  it('takes the footer copy from config.paginationLabels and follows config changes', async () => {
    const el = mount({ paginationLabels: { rangePrefix: 'Mostrando', pageDivider: 'de' } });
    await waitFor(() => expect(shadow(el).querySelector('.lp-datagrid-container')).not.toBeNull(), WAIT);

    expect(shadowContainer(el).style.getPropertyValue(LP_PAGINATION_RANGE_PREFIX_VAR)).toBe('"Mostrando "');
    expect(shadowContainer(el).style.getPropertyValue(LP_PAGINATION_PAGE_DIVIDER_VAR)).toBe('" de "');

    el.config = { rowData, columnDefs, paginationLabels: { rangePrefix: 'Zeige' } };

    await waitFor(
      () => expect(shadowContainer(el).style.getPropertyValue(LP_PAGINATION_RANGE_PREFIX_VAR)).toBe('"Zeige "'),
      WAIT,
    );
    expect(shadowContainer(el).style.getPropertyValue(LP_PAGINATION_PAGE_DIVIDER_VAR)).toBe('');
  });

  it('tags the rows-per-page list and still calls the consumer postProcessPopup', async () => {
    const consumerPostProcessPopup = vi.fn((params: PostProcessPopupParams<unknown>) =>
      params.ePopup.classList.contains(LP_PAGE_SIZE_LIST_CLASS),
    );
    // jsdom cannot measure AG Grid's default popup parent (no offsetParent); see the React test.
    const el = mount({ gridOptions: { popupParent: document.body, postProcessPopup: consumerPostProcessPopup } });
    const trigger = await waitFor(() => {
      const found = shadow(el).querySelector<HTMLElement>('.ag-paging-page-size .ag-picker-field-wrapper');
      expect(found).not.toBeNull();
      return found!;
    }, WAIT);

    fireEvent.mouseDown(trigger);

    const list = await waitFor(() => {
      const found = document.querySelector<HTMLElement>(`.${LP_PAGE_SIZE_LIST_CLASS}`);
      expect(found).not.toBeNull();
      return found!;
    }, WAIT);
    expect(consumerPostProcessPopup).toHaveBeenCalledWith(expect.objectContaining({ type: 'ag-list', ePopup: list }));
    expect(consumerPostProcessPopup.mock.results[0]?.value).toBe(true);
  });
});
