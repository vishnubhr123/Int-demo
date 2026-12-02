import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import type { GridApi } from 'ag-grid-community';
import { FloatingFilterPanel } from './FloatingFilterPanel';
// jsdom has no PointerEvent: without it fireEvent drops clientX / pointerId on pointer events.
if (typeof window.PointerEvent === 'undefined') {
  class PointerEventPolyfill extends MouseEvent {
    pointerId: number;
    constructor(type: string, params: PointerEventInit = {}) {
      super(type, params);
      this.pointerId = params.pointerId ?? 0;
    }
  }
  (window as unknown as { PointerEvent: typeof PointerEventPolyfill }).PointerEvent = PointerEventPolyfill;
}

/** Minimal AG Grid New Filters Tool Panel markup, one card per column. */
function fillHost(host: HTMLDivElement | null, columns: Array<{ colId: string; title: string }>) {
  if (!host || host.childElementCount > 0) return;
  const container = document.createElement('div');
  container.className = 'ag-filter-panel-container';
  for (const { colId, title } of columns) {
    const card = document.createElement('div');
    card.className = 'ag-filter-card';
    card.dataset.testCol = colId;
    const header = document.createElement('div');
    header.className = 'ag-filter-card-header';
    const expand = document.createElement('button');
    expand.className = 'ag-filter-card-expand';
    const label = document.createElement('span');
    label.className = 'ag-filter-card-title';
    label.textContent = title;
    expand.appendChild(label);
    header.appendChild(expand);
    card.appendChild(header);
    container.appendChild(card);
  }
  host.appendChild(container);
}

const COLUMNS = [
  { colId: 'name', title: 'Name' },
  { colId: 'vendor', title: 'Vendor' },
  { colId: 'status', title: 'Status' },
];

function fakeApi(model: Record<string, unknown> = {}) {
  const listeners = new Set<() => void>();
  const api = {
    isDestroyed: () => false,
    getFilterModel: vi.fn(() => model),
    getToolPanelInstance: vi.fn(() => ({ getState: () => ({ filters: COLUMNS.map(({ colId }) => ({ colId })) }) })),
    addEventListener: vi.fn((_type: string, listener: () => void) => listeners.add(listener)),
    removeEventListener: vi.fn((_type: string, listener: () => void) => listeners.delete(listener)),
    doFilterAction: vi.fn(),
  };
  return { api: api as unknown as GridApi, raw: api, emitFilterChanged: () => listeners.forEach((l) => l()) };
}

function renderPanel(
  options: {
    model?: Record<string, unknown>;
    onClose?: () => void;
    anchor?: { x: number; y: number; width: number; height: number };
  } = {},
) {
  const fake = fakeApi(options.model);
  const onClose = options.onClose ?? vi.fn();
  const utils = render(
    <FloatingFilterPanel
      open
      id="fp"
      api={fake.api}
      toolPanelId="filters"
      hostRef={(host) => fillHost(host, COLUMNS)}
      anchor={options.anchor ?? null}
      onClose={onClose}
    />,
  );
  const rowOrder = () =>
    Array.from(document.querySelectorAll<HTMLElement>('.ag-filter-card')).map((row) => row.dataset.testCol);
  return { ...utils, ...fake, onClose, rowOrder };
}

describe('FloatingFilterPanel', () => {
  it('renders a non-modal Filters dialog with the search count', async () => {
    renderPanel();
    const dialog = screen.getByRole('dialog', { name: 'Filters' });
    expect(dialog.getAttribute('aria-modal')).toBe('false');
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('3 of 3'));
  });

  it('filters the catalogue by name and clears the search', async () => {
    renderPanel();
    const search = screen.getByRole('searchbox', { name: 'Search for filter' });
    fireEvent.change(search, { target: { value: 'ven' } });
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('1 of 3'));
    const hidden = Array.from(document.querySelectorAll<HTMLElement>('[data-lp-filter-match="false"]')).map(
      (row) => row.dataset.testCol,
    );
    expect(hidden).toEqual(['name', 'status']);

    fireEvent.click(screen.getByRole('button', { name: 'Clear filter search' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('3 of 3'));
  });

  it('announces no matches', async () => {
    renderPanel();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search for filter' }), { target: { value: 'zzz' } });
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('No matching filters'));
  });

  it('marks applied filters, lists them first and restores the native order on close', async () => {
    const { rowOrder, unmount } = renderPanel({ model: { status: { filterType: 'set', values: ['Open'] } } });
    await waitFor(() => expect(rowOrder()).toEqual(['status', 'name', 'vendor']));
    const statusRow = document.querySelector<HTMLElement>('[data-test-col="status"]')!;
    expect(statusRow.dataset.lpFilterActive).toBe('true');
    const marker = statusRow.querySelector<HTMLElement>('.lp-datagrid-filter-panel__active-filter')!;
    expect(marker.hidden).toBe(false);
    expect(statusRow.querySelector('.ag-filter-card-expand')!.getAttribute('aria-describedby')).toBe(marker.id);

    const container = document.querySelector('.ag-filter-panel-container')!;
    unmount();
    expect(Array.from(container.children).map((row) => (row as HTMLElement).dataset.testCol)).toEqual([
      'name',
      'vendor',
      'status',
    ]);
    expect(container.querySelector('.lp-datagrid-filter-panel__active-filter')).toBeNull();
  });

  it('offers a per-row clear only on active rows and resets that one column', async () => {
    const { raw } = renderPanel({ model: { vendor: { filterType: 'text', filter: 'acme' } } });
    const clear = await screen.findByRole('button', { name: 'Clear Vendor filter' });
    expect(clear.closest('.lp-datagrid-filter-panel__row-clear')!.hasAttribute('hidden')).toBe(false);
    const nameClearHost = screen
      .getByRole('button', { name: 'Clear Name filter', hidden: true })
      .closest<HTMLElement>('.lp-datagrid-filter-panel__row-clear')!;
    expect(nameClearHost.hidden).toBe(true);

    fireEvent.click(clear);
    expect(raw.doFilterAction).toHaveBeenCalledWith({ colId: 'vendor', action: 'reset' });
  });

  it('updates the active markers when the filter model changes', async () => {
    const model: Record<string, unknown> = {};
    const { emitFilterChanged } = renderPanel({ model });
    const nameRow = await waitFor(() => {
      const row = document.querySelector<HTMLElement>('[data-test-col="name"]')!;
      expect(row.dataset.lpFilterActive).toBe('false');
      return row;
    });
    model.name = { filterType: 'text', filter: 'a' };
    act(() => emitFilterChanged());
    expect(nameRow.dataset.lpFilterActive).toBe('true');
  });

  it('closes with the close button and with an unhandled Escape', () => {
    const onClose = vi.fn();
    renderPanel({ onClose });
    fireEvent.click(screen.getByRole('button', { name: 'Close filters' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    const dialog = screen.getByRole('dialog', { name: 'Filters' });
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('ignores an Escape that a nested control already handled', () => {
    const onClose = vi.fn();
    renderPanel({ onClose });
    const search = screen.getByRole('searchbox', { name: 'Search for filter' });
    search.addEventListener('keydown', (event) => event.preventDefault());
    fireEvent.keyDown(search, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('opens under the anchor and moves when the header is dragged', () => {
    renderPanel({ anchor: { x: 100, y: 50, width: 32, height: 32 } });
    const dialog = screen.getByRole('dialog', { name: 'Filters' });
    expect(dialog.style.left).toBe('100px');
    expect(dialog.style.top).toBe('90px');

    // jsdom has no layout: report the dialog where it was placed so the drag offset is real.
    dialog.getBoundingClientRect = () =>
      ({
        left: 100,
        top: 90,
        width: 0,
        height: 0,
        x: 100,
        y: 90,
        right: 100,
        bottom: 90,
        toJSON: () => ({}),
      }) as DOMRect;
    const header = dialog.querySelector('header')!;
    fireEvent.pointerDown(header, { button: 0, pointerId: 1, clientX: 110, clientY: 100 });
    fireEvent.pointerMove(window, { pointerId: 1, clientX: 210, clientY: 160 });
    fireEvent.pointerUp(window, { pointerId: 1 });
    expect(dialog.style.left).toBe('200px');
    expect(dialog.style.top).toBe('150px');
  });

  it('renders nothing while closed', () => {
    const fake = fakeApi();
    render(
      <FloatingFilterPanel
        open={false}
        id="fp"
        api={fake.api}
        toolPanelId="filters"
        hostRef={() => undefined}
        onClose={() => undefined}
      />,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
