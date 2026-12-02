import { describe, it, expect, beforeAll, afterEach, beforeEach, vi } from 'vitest';
import { act, waitFor } from '@testing-library/react';
import { registerLineItemEditorElement, LPLineItemEditorElement } from './LineItemEditorWebComponent';
import type { FieldDescriptor } from './schema';

beforeAll(() => {
  registerLineItemEditorElement();
});

beforeEach(() => {
  // jsdom has no layout: give the grid a measurable width so it plans and renders rows.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    width: 1200, height: 400, top: 0, left: 0, right: 1200, bottom: 400, x: 0, y: 0, toJSON: () => ({}),
  } as DOMRect);
});
afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

/** Mount an element and let its async React root flush. */
async function mount(el: HTMLElement) {
  await act(async () => {
    document.body.appendChild(el);
    // allow the base class's mount + render microtasks to run
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe('<lp-line-item-editor> — editable by default', () => {
  it('registers the custom element', () => {
    expect(customElements.get('lp-line-item-editor')).toBe(LPLineItemEditorElement);
  });

  it('renders the invoice grid in EDITABLE mode by default (row menu and inputs present)', async () => {
    const el = document.createElement('lp-line-item-editor');
    el.setAttribute(
      'invoice',
      JSON.stringify({
        lineItems: [
          { rowId: '1', lineNumber: 1, itemName: 'Widget', quantity: 2, unitPrice: 3, extendedPrice: 6 },
        ],
      }),
    );
    await mount(el);
    const root = el.shadowRoot!;
    await waitFor(() => expect(root.querySelector('[aria-label="Line 1 actions"]')).toBeTruthy());
    expect(root.querySelector('input[aria-label^="Description, line 1"]')).toBeTruthy();
  });

  it('readonly attribute renders a non-editable grid (no row menu, no inputs)', async () => {
    const el = document.createElement('lp-line-item-editor');
    el.setAttribute('readonly', '');
    el.setAttribute(
      'invoice',
      JSON.stringify({ lineItems: [{ rowId: '1', itemName: 'Widget', quantity: 2 }] }),
    );
    await mount(el);
    const root = el.shadowRoot!;
    await waitFor(() => expect(root.querySelector('.ag-row')).toBeTruthy());
    expect(root.querySelector('[aria-label="Line 1 actions"]')).toBeNull();
    expect(root.querySelector('input[aria-label^="Description, line 1"]')).toBeNull();
  });
});

describe('<lp-line-item-editor> — dynamic schema via JS properties', () => {
  it('renders a custom schema set via the `fields` / `rows` properties', async () => {
    const el = document.createElement('lp-line-item-editor') as LPLineItemEditorElement;
    const fields: FieldDescriptor[] = [
      { id: 'product', label: 'Product', kind: 'text', flex: true },
      { id: 'cases', label: 'Cases', kind: 'number' },
      { id: 'total', label: 'Line Total', kind: 'number', role: 'subtotalSource' },
    ];
    el.fields = fields;
    el.rows = [{ rowId: 'a', product: 'Apples', cases: 4, total: 40 }];
    await mount(el);
    const root = el.shadowRoot!;
    await waitFor(() => expect(root.querySelector('.ag-row')).toBeTruthy());
    const headers = Array.from(root.querySelectorAll('.ag-header-cell-text')).map((node) => node.textContent?.trim());
    expect(headers).toContain('Product');
    expect(headers).toContain('Line Total');
    // Invoice columns must NOT be rendered as headers.
    expect(headers).not.toContain('SKU');
    expect(headers).not.toContain('Extended');
    // Dynamic value rendered in a cell (an editable input by default).
    const product = root.querySelector('input[aria-label^="Product, line 1"]') as HTMLInputElement | null;
    expect(product?.value).toBe('Apples');
  });
});

describe('<lp-line-item-editor>: popups stay inside the shadow root', () => {
  it('renders the UOM select popup inside the component shadow root, not document.body', async () => {
    const el = document.createElement('lp-line-item-editor') as LPLineItemEditorElement;
    el.uomOptions = [
      { value: 'EA', label: 'EA' },
      { value: 'CS', label: 'CS' },
    ];
    el.setAttribute(
      'invoice',
      JSON.stringify({ lineItems: [{ rowId: '1', lineNumber: 1, itemName: 'Widget', uom: 'EA', quantity: 2, unitPrice: 3, extendedPrice: 6 }] }),
    );
    await mount(el);
    const root = el.shadowRoot!;
    await waitFor(() => expect(root.querySelector('button[aria-label^="UOM, line 1"]')).toBeTruthy());
    await act(async () => {
      (root.querySelector('button[aria-label^="UOM, line 1"]') as HTMLButtonElement).click();
    });
    await waitFor(() => expect(root.querySelector('[role="listbox"], [role="option"]')).toBeTruthy());
    expect(document.body.querySelector(':scope > div [role="option"]')).toBeNull();
  });
});
