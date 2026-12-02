import { describe, it, expect, vi, afterEach } from 'vitest';
import { waitFor, fireEvent } from '@testing-library/react';
import type { GridApi } from 'ag-grid-community';
import { registerDataGridElement, type LPDataGridElement } from './DataGridWebComponent';
import type { DataGridProps, LPColDef } from './types';

registerDataGridElement();

/** Generous timeout: grid creation is slow when the whole suite runs. */
const WAIT = { timeout: 10_000 };

interface Row {
  id: number;
  name: string;
}

// The element is untyped (`DataGridProps<unknown>`), the same widening the WC stories use.
const columnDefs = [
  { field: 'id', headerName: 'ID' },
  { field: 'name', headerName: 'Name' },
] as LPColDef<Row>[] as LPColDef<unknown>[];
const rowData: Row[] = [
  { id: 1, name: 'Alpha' },
  { id: 2, name: 'Bravo' },
];

function mount(config: Partial<DataGridProps<unknown>>): LPDataGridElement {
  const el = document.createElement('lp-data-grid') as LPDataGridElement;
  document.body.appendChild(el);
  el.config = { rowData, columnDefs, height: 300, ...config };
  return el;
}

const panel = (el: LPDataGridElement) =>
  el.shadowRoot!.querySelector<HTMLElement>('[data-testid="lp-datagrid-empty-state"]');
const title = (el: LPDataGridElement) => el.shadowRoot!.querySelector('.lp-datagrid-empty-state__title')?.textContent;
const retryButton = (el: LPDataGridElement) => panel(el)?.querySelector('button');

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('<lp-data-grid> empty states', () => {
  it('renders the design-system no-data panel inside the shadow root', async () => {
    const el = mount({ rowData: [] });
    await waitFor(() => expect(panel(el)?.dataset.lpEmptyState).toBe('no-data'), WAIT);
    expect(title(el)).toBe('No records yet');
    expect(panel(el)!.querySelector('[role="status"]')?.getAttribute('aria-live')).toBe('polite');
    // The panel CSS ships inside the shadow root's own <style>.
    const shadowCss = [...el.shadowRoot!.querySelectorAll('style')].map((s) => s.textContent).join('\n');
    expect(shadowCss).toContain('.lp-datagrid-empty-state__title');
    // Font Awesome rules are injected into the shadow root so the panel icon renders.
    expect(el.shadowRoot!.querySelector('style[data-lp-fa]')).not.toBeNull();
    expect(panel(el)!.querySelector('.lp-icon.fa-box-open')).not.toBeNull();
  });

  it('applies config.emptyState overrides', async () => {
    const el = mount({ rowData: [], emptyState: { noData: { title: 'No facilities yet', body: null } } });
    await waitFor(() => expect(title(el)).toBe('No facilities yet'), WAIT);
    expect(el.shadowRoot!.querySelector('.lp-datagrid-empty-state__body')).toBeNull();
  });

  it('takes the no-data title from the no-rows-message attribute', async () => {
    const el = mount({ rowData: [] });
    await waitFor(() => expect(panel(el)).not.toBeNull(), WAIT);
    el.setAttribute('no-rows-message', 'Nothing yet');
    await waitFor(() => expect(title(el)).toBe('Nothing yet'), WAIT);
  });

  it('Clear Filters clears the filter and dispatches empty-state-action; a JS handler still runs', async () => {
    let api: GridApi<unknown> | null = null;
    const jsHandler = vi.fn();
    const el = mount({
      onGridReady: (a) => {
        api = a as GridApi<unknown>;
      },
      onEmptyStateAction: jsHandler,
    });
    const events: CustomEvent[] = [];
    el.addEventListener('empty-state-action', (e) => events.push(e as CustomEvent));

    await waitFor(() => expect(api).not.toBeNull(), WAIT);
    await waitFor(() => expect(api!.getDisplayedRowCount()).toBe(2), WAIT);
    api!.setFilterModel({ name: { filterType: 'text', type: 'equals', filter: 'zzz' } });
    await waitFor(() => expect(panel(el)?.dataset.lpEmptyState).toBe('no-results'), WAIT);

    const button = panel(el)!.querySelector('button')!;
    expect(button.textContent).toBe('Clear Filters');
    fireEvent.click(button);

    await waitFor(() => expect(api!.getDisplayedRowCount()).toBe(2), WAIT);
    expect(api!.getFilterModel()).toEqual({});
    expect(events).toHaveLength(1);
    expect(events[0].detail).toEqual({ state: 'noResults' });
    expect(events[0].bubbles && events[0].composed).toBe(true);
    expect(jsHandler).toHaveBeenCalledWith({ state: 'noResults', api });
  });
});

describe('<lp-data-grid> error state', () => {
  it('renders the design-system error panel via config.error with role="alert" inside the shadow root', async () => {
    const el = mount({ error: true });
    await waitFor(() => expect(panel(el)?.dataset.lpEmptyState).toBe('error'), WAIT);
    expect(title(el)).toBe('Unable to load data');
    expect(panel(el)!.querySelector('[role="alert"]')).not.toBeNull();
    // Red danger-colored title via the --error CSS modifier, shipped inside the shadow root.
    const shadowCss = [...el.shadowRoot!.querySelectorAll('style')].map((s) => s.textContent).join('\n');
    expect(shadowCss).toContain('.lp-datagrid-empty-state--error .lp-datagrid-empty-state__title');
    expect(shadowCss).toContain('color: var(--lp-color-danger, #b42318);');
    expect(panel(el)!.querySelector('.lp-icon.fa-triangle-exclamation')).not.toBeNull();
    expect(retryButton(el)?.textContent).toBe('Try Again');
  });

  it('applies config.error overrides and fires retry.onClick', async () => {
    const onClick = vi.fn();
    const el = mount({ error: { title: 'Unable to load facilities', retry: { label: 'Retry', onClick } } });
    await waitFor(() => expect(title(el)).toBe('Unable to load facilities'), WAIT);
    const button = retryButton(el)!;
    expect(button.textContent).toBe('Retry');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
