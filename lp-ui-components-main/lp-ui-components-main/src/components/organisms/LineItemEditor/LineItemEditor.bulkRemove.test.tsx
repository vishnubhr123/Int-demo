import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { LineItemEditor, type LineItemEditorProps } from './LineItemEditor';
import { useLineItemReviewState } from './useLineItemReviewState';
import type { FieldDescriptor, GenericGridRow } from './schema';
import type { InvoiceLineItemSource, StructuredLineItem } from './types';

const base = { uom: 'EA', unitPrice: 3, glCode: '5100', itemNumber: 'S' };
const lineItems = [
  { ...base, rowId: 'ok', lineNumber: 1, itemName: 'Gloves', quantity: 2, extendedPrice: 6 },
  { ...base, rowId: 'zero', lineNumber: 2, itemName: 'Saline', quantity: 0, extendedPrice: 0 },
  { ...base, rowId: 'blank', lineNumber: 3, itemName: 'Ghost', quantity: null, extendedPrice: 5 },
  { ...base, rowId: 'cw', lineNumber: 4, itemName: 'Ham', quantity: 0, catchweightQuantity: 3, extendedPrice: 9 },
] as unknown as StructuredLineItem[];
const invoice: InvoiceLineItemSource = { lineItems };

function mockWidth(width: number): void {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    width, height: 400, top: 0, left: 0, right: width, bottom: 400, x: 0, y: 0, toJSON: () => ({}),
  } as DOMRect);
}

type Extra = Partial<Pick<LineItemEditorProps, 'bulkRemove'>> &
  ({ isZeroLine?: undefined } | { isZeroLine: (row: GenericGridRow) => boolean; zeroLineHint: string });

function Harness(extra: Extra) {
  const review = useLineItemReviewState();
  return <LineItemEditor invoice={invoice} review={review} {...(extra as object)} />;
}

const rowsReady = (container: HTMLElement) =>
  waitFor(() => expect(container.querySelector('.leapfrog-line-item-grid .ag-row')).toBeTruthy());

beforeEach(() => mockWidth(1200));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('LineItemEditor bulkRemove action', () => {
  it("passes 'row', 'all' and 'zero' for the three controls", async () => {
    const removeRows = vi.fn();
    const { container, getByText, findByText } = render(<Harness bulkRemove={{ removeRows }} />);
    await rowsReady(container);

    fireEvent.click(container.querySelector('[aria-label="Line 1 actions"]') as HTMLElement);
    fireEvent.click(await findByText('Delete line'));
    expect(removeRows).toHaveBeenLastCalledWith(['ok'], 'row');

    fireEvent.click(getByText('Delete zero lines…'));
    fireEvent.click(await findByText('Delete 2 lines'));
    expect(removeRows).toHaveBeenLastCalledWith(['zero', 'cw'], 'zero');

    fireEvent.click(getByText('Delete all lines…'));
    fireEvent.click(await findByText('Delete 4 lines'));
    expect(removeRows).toHaveBeenLastCalledWith(['ok', 'zero', 'blank', 'cw'], 'all');
  });
});

describe('LineItemEditor isZeroLine', () => {
  const rule = (row: GenericGridRow) => row.quantity === null || row.quantity === 0;

  it('targets the rows the host picks, including a blank quantity, and shows the host hint', async () => {
    const removeRows = vi.fn();
    const { container, getByText, findByText } = render(
      <Harness
        bulkRemove={{ removeRows }}
        isZeroLine={(row) => row.quantity === null || (row.quantity === 0 && row.catchweightQuantity == null)}
        zeroLineHint="quantity of 0 or missing"
      />,
    );
    await rowsReady(container);
    fireEvent.click(getByText('Delete zero lines…'));
    expect((await findByText(/quantity of 0 or missing/)).textContent).toContain('quantity of 0 or missing');
    fireEvent.click(await findByText('Delete 2 lines'));
    expect(removeRows).toHaveBeenCalledWith(['zero', 'blank'], 'zero');
  });

  it('does not pass a row the host rejects even when its quantity is 0', async () => {
    const removeRows = vi.fn();
    const { container, getByText, findByText } = render(
      <Harness bulkRemove={{ removeRows }} isZeroLine={(row) => row.rowId === 'blank'} zeroLineHint="x" />,
    );
    await rowsReady(container);
    fireEvent.click(getByText('Delete zero lines…'));
    fireEvent.click(await findByText('Delete 1 line'));
    expect(removeRows).toHaveBeenCalledWith(['blank'], 'zero');
  });

  it('disables Delete zero lines when isZeroLine matches nothing', async () => {
    const { container, getByText } = render(<Harness isZeroLine={() => false} zeroLineHint="x" />);
    await rowsReady(container);
    expect((getByText('Delete zero lines…') as HTMLButtonElement).disabled).toBe(true);
  });

  it('never calls isZeroLine for a removed row, and passes catchweightQuantity', async () => {
    const seen: GenericGridRow[] = [];
    const isZeroLine = (row: GenericGridRow) => {
      seen.push(row);
      return rule(row);
    };
    const { container, findByText } = render(<Harness isZeroLine={isZeroLine} zeroLineHint="x" />);
    await rowsReady(container);
    expect(seen.some((row) => row.rowId === 'cw' && row.catchweightQuantity === 3)).toBe(true);
    seen.length = 0;
    fireEvent.click(container.querySelector('[aria-label="Line 2 actions"]') as HTMLElement);
    fireEvent.click(await findByText('Delete line'));
    await waitFor(() => expect(seen.length).toBeGreaterThan(0));
    expect(seen.some((row) => row.rowId === 'zero')).toBe(false);
  });

  it('calls isZeroLine for a reviewer-added row, with catchweightQuantity null', async () => {
    const seen: GenericGridRow[] = [];
    const isZeroLine = (row: GenericGridRow) => {
      seen.push(row);
      return false;
    };
    const { container, getByText } = render(<Harness isZeroLine={isZeroLine} zeroLineHint="x" />);
    await rowsReady(container);
    expect(seen.some((row) => row.added === true)).toBe(false);
    fireEvent.click(getByText('Add a line'));
    await waitFor(() => expect(seen.some((row) => row.added === true)).toBe(true));
    const added = seen.filter((row) => row.added === true);
    expect(added.every((row) => row.catchweightQuantity === null)).toBe(true);
  });

  it('shows no hint (not the default text) when the hint is missing at runtime', async () => {
    const { container, getByText, findByText, queryByText } = render(
      <Harness {...({ isZeroLine: rule } as unknown as Extra)} />,
    );
    await rowsReady(container);
    fireEvent.click(getByText('Delete zero lines…'));
    await findByText('Delete 3 lines');
    expect(queryByText(/quantity or extended price of 0/)).toBeNull();
  });

  it('requires zeroLineHint with isZeroLine in TypeScript', () => {
    // @ts-expect-error isZeroLine without zeroLineHint must not compile.
    const missingHint: LineItemEditorProps = { invoice, isZeroLine: () => true };
    // @ts-expect-error zeroLineHint without isZeroLine must not compile.
    const missingRule: LineItemEditorProps = { invoice, zeroLineHint: 'x' };
    expect([missingHint, missingRule]).toHaveLength(2);
  });

  it('replaces the subtotalSource default in custom fields mode', async () => {
    const removeRows = vi.fn();
    const fields: FieldDescriptor[] = [
      { id: 'product', label: 'Product', kind: 'text', flex: true },
      { id: 'amount', label: 'Amount', kind: 'number', role: 'subtotalSource' },
    ];
    const source = {
      lineItems: [
        { rowId: 'p1', lineNumber: 1, product: 'Apples', amount: 0 },
        { rowId: 'p2', lineNumber: 2, product: 'Pears', amount: 4 },
      ],
    } as unknown as InvoiceLineItemSource;
    function Custom() {
      const review = useLineItemReviewState();
      return (
        <LineItemEditor
          invoice={source}
          review={review}
          fields={fields}
          bulkRemove={{ removeRows }}
          isZeroLine={(row) => row.product === 'Pears'}
          zeroLineHint="pears"
        />
      );
    }
    const { container, getByText, findByText } = render(<Custom />);
    await rowsReady(container);
    fireEvent.click(getByText('Delete zero lines…'));
    fireEvent.click(await findByText('Delete 1 line'));
    expect(removeRows).toHaveBeenCalledWith(['p2'], 'zero');
  });

  it('keeps the default rule and hint without the new props', async () => {
    const removeRows = vi.fn();
    const { container, getByText, findByText } = render(<Harness bulkRemove={{ removeRows }} />);
    await rowsReady(container);
    fireEvent.click(getByText('Delete zero lines…'));
    await findByText(/quantity or extended price of 0/);
    fireEvent.click(await findByText('Delete 2 lines'));
    expect(removeRows).toHaveBeenCalledWith(['zero', 'cw'], 'zero');
  });
});
