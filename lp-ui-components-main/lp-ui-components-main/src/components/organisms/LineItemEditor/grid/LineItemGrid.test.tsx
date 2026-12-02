import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { LineItemGrid, type LineItemGridRow } from './LineItemGrid';

const rows: LineItemGridRow[] = [
  { rowId: 'a', lineNumber: 1, itemNumber: 'SKU-1', itemName: 'Gloves', quantity: 2, uom: 'BX', unitPrice: 5, extendedPrice: 10, glCode: '5100' },
  { rowId: 'b', lineNumber: 2, itemNumber: 'SKU-2', itemName: 'Saline', quantity: 1, uom: 'EA', unitPrice: 3, extendedPrice: 3, glCode: '5100', removed: true },
];

function mockWidth(width: number): void {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    width, height: 400, top: 0, left: 0, right: width, bottom: 400, x: 0, y: 0, toJSON: () => ({}),
  } as DOMRect);
}

beforeEach(() => mockWidth(1200));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('LineItemGrid', () => {
  it('renders read-only values without inputs', async () => {
    const { container } = render(<LineItemGrid rows={rows} />);
    await waitFor(() => expect(container.querySelector('.ag-row')).toBeTruthy());
    expect(container.textContent).toContain('Gloves');
    expect(container.querySelector('input.quiet-editable-grid-cell__input, .quiet-editable-grid-cell input')).toBeNull();
  });

  it('commits an edited field on blur through onEdit', async () => {
    const onEdit = vi.fn();
    const { container } = render(<LineItemGrid rows={rows} editable onEdit={onEdit} />);
    await waitFor(() => expect(container.querySelector('input[aria-label^="Description, line 1"]')).toBeTruthy());
    const input = container.querySelector('input[aria-label^="Description, line 1"]') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Nitrile gloves' } });
    fireEvent.blur(input);
    expect(onEdit).toHaveBeenCalledWith('a', 'itemName', 'Nitrile gloves');
  });

  it('does not call onEdit when the value is unchanged', async () => {
    const onEdit = vi.fn();
    const { container } = render(<LineItemGrid rows={rows} editable onEdit={onEdit} />);
    await waitFor(() => expect(container.querySelector('input[aria-label^="Description, line 1"]')).toBeTruthy());
    fireEvent.blur(container.querySelector('input[aria-label^="Description, line 1"]') as HTMLInputElement);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('does not render inputs for a removed row', async () => {
    const { container } = render(<LineItemGrid rows={rows} editable onEdit={vi.fn()} />);
    await waitFor(() => expect(container.querySelector('.ag-row')).toBeTruthy());
    expect(container.querySelector('input[aria-label^="Description, line 2"]')).toBeNull();
  });

  it('shows footer actions only when their callbacks are provided, and confirms bulk deletes', async () => {
    const onAddLine = vi.fn();
    const onBulkDelete = vi.fn();
    const { getByText, queryByText, findByText, rerender, container } = render(<LineItemGrid rows={rows} />);
    await waitFor(() => expect(container.querySelector('.ag-row')).toBeTruthy());
    expect(queryByText('Add a line')).toBeNull();
    rerender(<LineItemGrid rows={rows} onAddLine={onAddLine} onBulkDelete={onBulkDelete} />);
    fireEvent.click(getByText('Add a line'));
    expect(onAddLine).toHaveBeenCalledTimes(1);
    // No live line has a 0, so "Delete zero lines" is disabled; "Delete all" confirms first.
    expect((getByText('Delete zero lines…') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(getByText('Delete all lines…'));
    expect(onBulkDelete).not.toHaveBeenCalled();
    fireEvent.click(await findByText('Delete 1 line'));
    expect(onBulkDelete).toHaveBeenCalledWith('all');
  });

  it('uses the labelled small view with chips below the boundary', async () => {
    mockWidth(420);
    const { container } = render(<LineItemGrid rows={rows} />);
    await waitFor(() => expect(container.querySelector('.leapfrog-line-item-grid-labelled')).toBeTruthy());
    expect(container.querySelector('.leapfrog-line-item-grid-default')).toBeNull();
  });

  it('renders a select cell for a select field with options', async () => {
    const { container } = render(
      <LineItemGrid rows={rows} editable onEdit={vi.fn()} selectOptions={{ uom: [{ value: 'BX', label: 'BX' }] }} />,
    );
    await waitFor(() => expect(container.querySelector('button[aria-label^="UOM, line 1"]')).toBeTruthy());
  });

  it('strokes a flagged field until the row is confirmed', async () => {
    const flagged = [{ ...rows[0], flags: new Set(['quantity']) }];
    const { container, rerender } = render(<LineItemGrid rows={flagged} editable onEdit={vi.fn()} />);
    await waitFor(() => expect(container.querySelector('[data-stroke="warning"], .quiet-editable-grid-cell[data-stroke]')).toBeTruthy());
    rerender(<LineItemGrid rows={[{ ...flagged[0], confirmed: true }]} editable onEdit={vi.fn()} />);
    await waitFor(() => expect(container.querySelector('.quiet-editable-grid-cell[data-stroke]')).toBeNull());
  });

  it('renders a custom schema', async () => {
    const fields = [
      { id: 'product', label: 'Product', kind: 'text' as const, flex: true },
      { id: 'total', label: 'Total', kind: 'number' as const },
    ];
    const { container } = render(
      <LineItemGrid rows={[{ rowId: 'x', lineNumber: 1, product: 'Apples', total: 4 }]} fields={fields} />,
    );
    await waitFor(() => expect(container.querySelector('[col-id="product"]')).toBeTruthy());
    expect(container.querySelector('[col-id="itemName"]')).toBeNull();
    expect(container.textContent).toContain('Apples');
  });

  it('flags a line arithmetic mismatch with a named mark', async () => {
    const { container } = render(<LineItemGrid rows={[{ ...rows[0], mathMismatch: true }]} />);
    await waitFor(() => expect(container.querySelector('[aria-label="Line arithmetic does not match"]')).toBeTruthy());
  });
});
