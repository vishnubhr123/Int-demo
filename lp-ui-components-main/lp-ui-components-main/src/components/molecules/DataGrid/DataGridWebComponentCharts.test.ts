import { describe, it, expect, vi, afterEach } from 'vitest';
import { waitFor } from '@testing-library/react';
import { registerDataGridElement, pinEventTarget, type LPDataGridElement } from './DataGridWebComponent';
import type { LPColDef } from './types';

registerDataGridElement();

/** Generous timeout: grid creation is slow when the whole suite runs in parallel. */
const WAIT = { timeout: 10_000 };

interface Row {
  region: string;
  beds: number;
}
const typedColumnDefs: LPColDef<Row>[] = [
  { field: 'region', headerName: 'Region' },
  { field: 'beds', headerName: 'Beds' },
];
// The element is untyped (`DataGridProps<unknown>`), the same widening the existing WC story uses.
const columnDefs = typedColumnDefs as LPColDef<unknown>[];
const rowData = [
  { region: 'North', beds: 10 },
  { region: 'South', beds: 20 },
];

function mount(): LPDataGridElement {
  const el = document.createElement('lp-data-grid') as LPDataGridElement;
  document.body.appendChild(el);
  return el;
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('<lp-data-grid> drag start target in Shadow DOM', () => {
  it('a stored mousedown event still points at the cell after dispatch (range selection)', async () => {
    const el = mount();
    el.config = { rowData, columnDefs, height: 200, charts: true };
    await waitFor(() => expect(el.shadowRoot!.querySelector('.ag-cell')).not.toBeNull(), WAIT);
    const cell = el.shadowRoot!.querySelector('.ag-cell') as HTMLElement;

    let stored: Event | null = null;
    cell.addEventListener('mousedown', (e) => (stored = e), { once: true });
    cell.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true, button: 0 }));

    // Browsers re-target this to the host once dispatch ends; AG Grid reads it afterwards.
    expect(stored!.target).toBe(cell);
  });

  it('during dispatch, listeners outside the shadow root still see the host (menu outside-click)', async () => {
    const el = mount();
    el.config = { rowData, columnDefs, height: 200, charts: true };
    await waitFor(() => expect(el.shadowRoot!.querySelector('.ag-cell')).not.toBeNull(), WAIT);
    const cell = el.shadowRoot!.querySelector('.ag-cell') as HTMLElement;

    let seenByDocument: EventTarget | null = null;
    const onDoc = (e: Event) => (seenByDocument = e.target);
    document.addEventListener('mousedown', onDoc);
    cell.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true, button: 0 }));
    document.removeEventListener('mousedown', onDoc);

    expect(seenByDocument).toBe(el);
  });

  it('pinEventTarget leaves an already-pinned event alone', () => {
    const a = document.createElement('div');
    const b = document.createElement('div');
    const event = new MouseEvent('mousedown');
    Object.defineProperty(event, 'target', { value: a, configurable: true });
    Object.defineProperty(event, 'composedPath', { value: () => [b] });
    pinEventTarget(event);
    expect(event.target).toBe(a);
  });
});

describe('<lp-data-grid> charts (FR-14)', () => {
  it('turns charts on through config.charts, inside the shadow root', async () => {
    const el = mount();
    el.config = { rowData, columnDefs, height: 200, charts: { chartTypes: ['pie'] } };
    await waitFor(
      () =>
        expect(
          el.shadowRoot!.querySelector('.lp-datagrid-container[data-charts="on"] .ag-root-wrapper'),
        ).not.toBeNull(),
      WAIT,
    );
  });

});
