import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LineItemEditor } from './LineItemEditor';
import { useLineItemReviewState } from './useLineItemReviewState';
import type { FieldDescriptor, SemanticsConfig } from './schema';
import type { InvoiceLineItemSource, StructuredLineItem } from './types';

const lineItems = [
  {
    rowId: 'a',
    lineNumber: 1,
    itemNumber: 'S1',
    itemName: 'Gloves',
    uom: 'BX',
    quantity: 2,
    unitPrice: 5,
    extendedPrice: 10,
    glCode: '5100',
  },
  {
    rowId: 'b',
    lineNumber: 2,
    itemNumber: 'S2',
    itemName: 'Saline',
    uom: 'EA',
    quantity: 0,
    unitPrice: 3,
    extendedPrice: 0,
    glCode: '5100',
  },
] as unknown as StructuredLineItem[];
const invoice: InvoiceLineItemSource = { lineItems };

function mockWidth(width: number): void {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    width,
    height: 400,
    top: 0,
    left: 0,
    right: width,
    bottom: 400,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect);
}

function Harness({ source = invoice, onAddLine }: { source?: InvoiceLineItemSource; onAddLine?: () => void }) {
  const review = useLineItemReviewState();
  return (
    <>
      <LineItemEditor invoice={source} review={review} onAddLine={onAddLine} />
      <output data-testid="removed">{[...review.state.removedRows].join(',')}</output>
      <output data-testid="confirmed">{[...review.state.confirmedRows].join(',')}</output>
      <output data-testid="edits">{[...review.state.edits.entries()].map(([k, v]) => `${k}=${v}`).join(',')}</output>
      <output data-testid="added">{review.state.addedRows.length}</output>
    </>
  );
}

const rowsReady = (container: HTMLElement) =>
  waitFor(() => expect(container.querySelector('.leapfrog-line-item-grid .ag-row')).toBeTruthy());

beforeEach(() => mockWidth(1200));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('LineItemEditor: invoice preset', () => {
  it('renders read-only without inputs, menus or footer when review is omitted', async () => {
    const { container } = render(<LineItemEditor invoice={invoice} />);
    await rowsReady(container);
    expect(container.textContent).toContain('Gloves');
    expect(
      container.querySelector('.ag-center-cols-container input, .ag-pinned-right-cols-container input'),
    ).toBeNull();
    expect(container.querySelector('[aria-label="Line 1 actions"]')).toBeNull();
    expect(screen.queryByText('Add a line')).toBeNull();
  });

  it('shows the heading and the items subtotal', async () => {
    const { container } = render(<LineItemEditor invoice={invoice} heading="Items" />);
    await rowsReady(container);
    expect(screen.getByRole('heading', { name: 'Items' })).toBeTruthy();
    expect(screen.getByTestId('lp-line-item-editor-subtotal').textContent).toBe('$10.00');
  });

  it('hides the header when showHeader is false', async () => {
    const { container } = render(<LineItemEditor invoice={invoice} showHeader={false} />);
    await rowsReady(container);
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('routes an edit into the review state', async () => {
    const { container, getByTestId } = render(<Harness />);
    await waitFor(() => expect(container.querySelector('input[aria-label^="Description, line 1"]')).toBeTruthy());
    const input = container.querySelector('input[aria-label^="Description, line 1"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Nitrile' } });
    fireEvent.blur(input);
    expect(getByTestId('edits').textContent).toBe('a:itemName=Nitrile');
  });

  it('keeps Extended read-only (it is derived)', async () => {
    const { container } = render(<Harness />);
    await rowsReady(container);
    expect(container.querySelector('input[aria-label^="Extended, line 1"]')).toBeNull();
  });

  it('soft-removes a line from the row menu, then undoes it', async () => {
    const { container, getByTestId, findByText } = render(<Harness />);
    await waitFor(() => expect(container.querySelector('[aria-label="Line 1 actions"]')).toBeTruthy());
    fireEvent.click(container.querySelector('[aria-label="Line 1 actions"]') as HTMLElement);
    fireEvent.click(await findByText('Delete line'));
    expect(getByTestId('removed').textContent).toBe('a');
    fireEvent.click(container.querySelector('[aria-label="Line 1 actions"]') as HTMLElement);
    fireEvent.click(await findByText('Undo delete'));
    expect(getByTestId('removed').textContent).toBe('');
  });

  it('flags a line arithmetic mismatch and confirms it from the gutter status icon', async () => {
    const mismatched = {
      lineItems: [{ ...lineItems[0], extendedPrice: 99 }],
    } as unknown as InvoiceLineItemSource;
    const { container, getByTestId } = render(<Harness source={mismatched} />);
    await waitFor(() => expect(container.querySelector('[aria-label="Line arithmetic does not match"]')).toBeTruthy());
    fireEvent.click(container.querySelector('[aria-label="Confirm line 1 correctness"]') as HTMLElement);
    expect(getByTestId('confirmed').textContent).toBe('a');
    await waitFor(() => expect(container.querySelector('[aria-label="Line 1 confirmed"]')).toBeTruthy());
    await waitFor(() => expect(container.querySelector('[aria-label="Line arithmetic does not match"]')).toBeNull());
  });

  it('outlines a confidence-marked cell with a tooltip and offers no Confirm', async () => {
    const message = 'Confidence 82%, below the 90% threshold.';
    function Marked() {
      const review = useLineItemReviewState();
      return <LineItemEditor invoice={invoice} review={review} confidenceMarks={{ a: { quantity: message, extendedPrice: message } }} />;
    }
    const { container } = render(<Marked />);
    // Editable cell: warning stroke, tooltip, and the description wired to the input.
    await waitFor(() => expect(container.querySelector('input[aria-label^="Qty, line 1"], input[aria-label^="Quantity, line 1"]')).toBeTruthy());
    const input = container.querySelector('input[aria-label$="line 1"][aria-describedby]') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.closest('.quiet-editable-grid-cell')?.getAttribute('data-stroke')).toBe('warning');
    expect(input.closest('[data-confidence-mark="true"]')?.getAttribute('title')).toBe(message);
    expect(document.getElementById(input.getAttribute('aria-describedby') as string)?.textContent).toBe(message);
    // Read-only derived cell: marked with the same tooltip.
    expect(container.querySelector('.leapfrog-line-item-value[data-field-id="extendedPrice"][data-confidence-mark="true"]')?.getAttribute('title')).toBe(message);
    // The unmarked row 2 carries no mark, and no row offers Confirm.
    expect(container.querySelectorAll('[data-confidence-mark="true"]')).toHaveLength(2);
    expect(container.querySelector('[aria-label^="Confirm line"]')).toBeNull();
  });
  it('keeps Confirm for a mismatched row that also carries a confidence mark, and keeps the mark after confirming', async () => {
    const message = 'Confidence 82%, below the 90% threshold.';
    const mismatched = { lineItems: [{ ...lineItems[0], extendedPrice: 99 }] } as unknown as InvoiceLineItemSource;
    function Marked() {
      const review = useLineItemReviewState();
      return (
        <>
          <LineItemEditor invoice={mismatched} review={review} confidenceMarks={{ a: { quantity: message } }} />
          <output data-testid="confirmed">{[...review.state.confirmedRows].join(',')}</output>
        </>
      );
    }
    const { container, getByTestId } = render(<Marked />);
    await waitFor(() => expect(container.querySelector('[aria-label="Confirm line 1 correctness"]')).toBeTruthy());
    fireEvent.click(container.querySelector('[aria-label="Confirm line 1 correctness"]') as HTMLElement);
    expect(getByTestId('confirmed').textContent).toBe('a');
    await waitFor(() => expect(container.querySelector('[aria-label="Line 1 confirmed"]')).toBeTruthy());
    expect(container.querySelector('input[data-confidence-mark], [data-confidence-mark="true"] input')).toBeTruthy();
  });
  it('bulk-deletes zero lines only after the reviewer confirms', async () => {
    const { getByText, getByTestId, findByText, container } = render(<Harness />);
    await rowsReady(container);
    fireEvent.click(getByText('Delete zero lines…'));
    expect(getByTestId('removed').textContent).toBe('');
    fireEvent.click(await findByText('Delete 1 line'));
    expect(getByTestId('removed').textContent).toBe('b');
  });

  it('cancelling the bulk-delete dialog removes nothing', async () => {
    const { getByText, getByTestId, findByText, container } = render(<Harness />);
    await rowsReady(container);
    fireEvent.click(getByText('Delete all lines…'));
    fireEvent.click(await findByText('Cancel'));
    expect(getByTestId('removed').textContent).toBe('');
  });

  it('bulk-deletes every live line after confirming', async () => {
    const { getByText, getByTestId, findByText, container } = render(<Harness />);
    await rowsReady(container);
    fireEvent.click(getByText('Delete all lines…'));
    fireEvent.click(await findByText('Delete 2 lines'));
    expect(getByTestId('removed').textContent).toBe('a,b');
  });

  it('disables Delete zero lines when no line is zero', async () => {
    const { getByText, container } = render(<Harness source={{ lineItems: [lineItems[0]] }} />);
    await rowsReady(container);
    expect((getByText('Delete zero lines…') as HTMLButtonElement).disabled).toBe(true);
    expect((getByText('Delete all lines…') as HTMLButtonElement).disabled).toBe(false);
  });

  it('adds a blank line after the async persistence resolves', async () => {
    const onAddLine = vi.fn().mockResolvedValue(undefined);
    const { getByText, getByTestId, container } = render(<Harness onAddLine={onAddLine} />);
    await rowsReady(container);
    fireEvent.click(getByText('Add a line'));
    await waitFor(() => expect(getByTestId('added').textContent).toBe('1'));
    expect(onAddLine).toHaveBeenCalledTimes(1);
  });

  it('does not add a phantom line when persistence rejects', async () => {
    const onAddLine = vi.fn().mockRejectedValue(new Error('nope'));
    const { getByText, getByTestId, container } = render(<Harness onAddLine={onAddLine} />);
    await rowsReady(container);
    fireEvent.click(getByText('Add a line'));
    await waitFor(() => expect(onAddLine).toHaveBeenCalled());
    expect(getByTestId('added').textContent).toBe('0');
  });

  it('tells the reviewer when an add fails, and clears the message on the next successful add', async () => {
    const onAddLine = vi.fn().mockRejectedValueOnce(new Error('nope')).mockResolvedValueOnce(undefined);
    const { getByText, getByTestId, findByRole, queryByRole, container } = render(<Harness onAddLine={onAddLine} />);
    await rowsReady(container);
    fireEvent.click(getByText('Add a line'));
    expect((await findByRole('alert')).textContent).toBe(
      'Could not add a line. Check the invoice before trying again.',
    );
    fireEvent.click(getByText('Add a line'));
    await waitFor(() => expect(getByTestId('added').textContent).toBe('1'));
    expect(queryByRole('alert')).toBeNull();
  });

  it('names the zero rule and Undo in the bulk-delete confirmation', async () => {
    const { getByText, findByText, container } = render(<Harness />);
    await rowsReady(container);
    fireEvent.click(getByText('Delete zero lines…'));
    await findByText('Delete 1 line');
    expect(document.body.textContent).toContain('(quantity or extended price of 0)');
    expect(document.body.textContent).toContain('A deleted line can be restored with Undo delete from its line menu.');
    expect(document.body.textContent).not.toContain('until you leave this invoice');
  });

  it('drops the GL Code column when showGlCode is false', async () => {
    const { container } = render(<LineItemEditor invoice={invoice} showGlCode={false} />);
    await rowsReady(container);
    expect(container.querySelector('[col-id="glCode"]')).toBeNull();
    expect(container.querySelector('[col-id="itemName"]')).toBeTruthy();
  });

  it('shows the empty state with an add action when there are no lines', () => {
    render(<Harness source={{ lineItems: [] }} />);
    expect(screen.getByTestId('lp-items-empty')).toBeTruthy();
    expect(screen.getByText('Add a line')).toBeTruthy();
  });

  it('switches to the labelled small view in a narrow container', async () => {
    mockWidth(420);
    const { container } = render(<LineItemEditor invoice={invoice} />);
    await waitFor(() => expect(container.querySelector('.leapfrog-line-item-grid-labelled')).toBeTruthy());
  });
});

describe('LineItemEditor: custom fields schema', () => {
  const fields: FieldDescriptor[] = [
    { id: 'product', label: 'Product', kind: 'text', flex: true, required: true },
    { id: 'department', label: 'Department', kind: 'text', select: true },
    { id: 'cases', label: 'Cases', kind: 'number', required: true },
    { id: 'cost', label: 'Unit Cost', kind: 'number' },
    { id: 'total', label: 'Line Total', kind: 'number', role: 'subtotalSource' },
  ];
  const semantics: SemanticsConfig = {
    derivedCheck: { factors: ['cases', 'cost'], equals: 'total', tolerance: 0.01 },
    attentionField: 'total',
  };
  const source = {
    lineItems: [
      { rowId: 'a', lineNumber: 1, product: 'Apples', department: 'Produce', cases: 4, cost: 9.5, total: 38 },
      { rowId: 'b', lineNumber: 2, product: 'Milk', department: 'Dairy', cases: 2, cost: 12, total: 24 },
    ],
  } as unknown as InvoiceLineItemSource;

  it('renders the schema headers, not the invoice columns', async () => {
    const { container } = render(<LineItemEditor invoice={source} fields={fields} semantics={semantics} />);
    await rowsReady(container);
    const headers = [...container.querySelectorAll('.ag-header-cell-text')].map((node) => node.textContent);
    expect(headers).toEqual(expect.arrayContaining(['Product', 'Department', 'Cases', 'Unit Cost', 'Line Total']));
    expect(headers).not.toContain('SKU');
    expect(headers).not.toContain('Extended');
  });

  it('renders generic row values', async () => {
    const { container } = render(<LineItemEditor invoice={source} fields={fields} semantics={semantics} />);
    await rowsReady(container);
    expect(container.textContent).toContain('Apples');
    expect(container.textContent).toContain('Milk');
  });

  it('computes the subtotal from the subtotalSource field (38 + 24 = 62)', async () => {
    const { container } = render(<LineItemEditor invoice={source} fields={fields} semantics={semantics} />);
    await rowsReady(container);
    expect(screen.getByTestId('lp-line-item-editor-subtotal').textContent).toBe('$62.00');
  });

  it('shows N/A when no field is the subtotal source', async () => {
    const noRole = fields.map((field) => (field.id === 'total' ? { ...field, role: undefined } : field));
    const { container } = render(<LineItemEditor invoice={source} fields={noRole} />);
    await rowsReady(container);
    expect(screen.getByTestId('lp-line-item-editor-subtotal').textContent).toBe('N/A');
  });

  it('flags the derived check on the attention field', async () => {
    const wrong = {
      lineItems: [{ rowId: 'a', lineNumber: 1, product: 'Apples', cases: 4, cost: 9.5, total: 50 }],
    } as unknown as InvoiceLineItemSource;
    const { container } = render(<LineItemEditor invoice={wrong} fields={fields} semantics={semantics} />);
    await waitFor(() =>
      expect(container.querySelector('[col-id="total"] [aria-label="Line arithmetic does not match"]')).toBeTruthy(),
    );
  });

  it('overlays session edits onto generic rows and does not offer Add a line', () => {
    function SchemaHarness() {
      const review = useLineItemReviewState();
      return <LineItemEditor invoice={source} fields={fields} semantics={semantics} review={review} />;
    }
    const { container } = render(<SchemaHarness />);
    return waitFor(() => expect(container.querySelector('input[aria-label^="Product, line 1"]')).toBeTruthy()).then(
      async () => {
        const input = container.querySelector('input[aria-label^="Product, line 1"]') as HTMLInputElement;
        fireEvent.change(input, { target: { value: 'Pears' } });
        fireEvent.blur(input);
        await waitFor(() =>
          expect((container.querySelector('input[aria-label^="Product, line 1"]') as HTMLInputElement).value).toBe(
            'Pears',
          ),
        );
        expect(screen.queryByText('Add a line')).toBeNull();
        expect(screen.getByText('Delete all lines…')).toBeTruthy();
      },
    );
  });
});
