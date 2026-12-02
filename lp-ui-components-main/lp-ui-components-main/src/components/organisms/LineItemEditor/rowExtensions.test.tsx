import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { LineItemEditor } from './LineItemEditor';
import { useLineItemReviewState } from './useLineItemReviewState';
import type { LineItemRowExtensions } from './rowExtensions';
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
    quantity: 1,
    unitPrice: 3,
    extendedPrice: 3,
    glCode: '5100',
  },
] as unknown as StructuredLineItem[];
const invoice: InvoiceLineItemSource = { lineItems };

function mockWidth(width: number): void {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    width,
    height: 60,
    top: 0,
    left: 0,
    right: width,
    bottom: 60,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect);
}

/** A host that marks lines as credits from the row menu and opens a strip per line. */
function Host({ readOnly = false }: Readonly<{ readOnly?: boolean }>) {
  const review = useLineItemReviewState();
  const [credits, setCredits] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (set: ReadonlySet<string>, id: string) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  };
  const rowExtensions: LineItemRowExtensions = {
    actions: (row) => [
      {
        id: 'credit',
        label: credits.has(row.rowId) ? 'Unmark credit' : 'Mark credit',
        icon: 'arrow-rotate-left',
        onSelect: (target) => setCredits((set) => toggle(set, target.rowId)),
      },
      { id: 'notes', label: 'Show notes', onSelect: (target) => setOpen((set) => toggle(set, target.rowId)) },
      // Reserved ids are ignored so a host cannot shadow the built-ins.
      { id: 'remove', label: 'Shadow remove', onSelect: () => undefined },
    ],
    indicators: (row) =>
      credits.has(row.rowId) ? [{ id: 'credit', icon: 'arrow-rotate-left', label: 'Credit line', tone: 'info' }] : [],
    strip: (row) =>
      open.has(row.rowId) ? <p data-testid={`strip-${row.rowId}`}>Notes for {String(row.values.itemName)}</p> : null,
  };
  return <LineItemEditor invoice={invoice} review={readOnly ? undefined : review} rowExtensions={rowExtensions} />;
}

const openMenu = async (container: HTMLElement, line: number) => {
  await waitFor(() => expect(container.querySelector(`[aria-label="Line ${line} actions"]`)).toBeTruthy());
  fireEvent.click(container.querySelector(`[aria-label="Line ${line} actions"]`) as HTMLElement);
};

beforeEach(() => mockWidth(1200));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('LineItemEditor: row extensions', () => {
  it('lists host actions before the built-in Delete line and ignores reserved ids', async () => {
    const { container } = render(<Host />);
    await openMenu(container, 1);
    const labels = (await screen.findAllByRole('menuitem')).map((item) =>
      item.textContent?.replace(/[\uE000-\uF8FF]/g, '').trim(),
    );
    expect(labels).toEqual(['Mark credit', 'Show notes', 'Delete line']);
    expect(screen.queryByText('Shadow remove')).toBeNull();
  });

  it('runs the action with the row context and shows the host indicator beside the line number', async () => {
    const { container } = render(<Host />);
    await openMenu(container, 2);
    fireEvent.click(await screen.findByText('Mark credit'));
    await waitFor(() => expect(screen.getByRole('img', { name: 'Line 2: Credit line' })).toBeTruthy());
    expect(screen.queryByRole('img', { name: 'Line 1: Credit line' })).toBeNull();
    await openMenu(container, 2);
    expect(await screen.findByText('Unmark credit')).toBeTruthy();
  });

  it('renders the host strip as a full-width row under its line with the current values', async () => {
    const { container } = render(<Host />);
    await openMenu(container, 1);
    fireEvent.click(await screen.findByText('Show notes'));
    const strip = await screen.findByTestId('strip-a');
    expect(strip.textContent).toBe('Notes for Gloves');
    expect(container.querySelector('[data-strip-for="a"]')).toBeTruthy();
    expect(screen.queryByTestId('strip-b')).toBeNull();
  });

  it('offers host actions on a read-only editor without the built-in remove', async () => {
    const { container } = render(<Host readOnly />);
    await openMenu(container, 1);
    const labels = (await screen.findAllByRole('menuitem')).map((item) =>
      item.textContent?.replace(/[\uE000-\uF8FF]/g, '').trim(),
    );
    expect(labels).toEqual(['Mark credit', 'Show notes']);
  });

  it('reports focus entering a line and marks the host-active line in the gutter', async () => {
    const focused: string[] = [];
    const { container } = render(
      <LineItemEditor
        invoice={invoice}
        review={undefined}
        rowExtensions={{
          onRowFocus: (row) => focused.push(row.rowId),
          isRowActive: (row) => row.rowId === 'b',
        }}
      />,
    );
    await waitFor(() => expect(container.querySelector('.leapfrog-line-item-grid .ag-row')).toBeTruthy());
    const lineTwo = container.querySelector('.ag-row[row-id="b"]') as HTMLElement;
    fireEvent.focus(lineTwo);
    expect(focused).toEqual(['b']);
    const activeStacks = container.querySelectorAll('.leapfrog-line-item-linestack[data-active="true"]');
    expect(activeStacks).toHaveLength(1);
    expect(activeStacks[0].closest('.ag-row')?.getAttribute('row-id')).toBe('b');
  });

  it('marks the host-active field', async () => {
    const { container } = render(
      <LineItemEditor
        invoice={invoice}
        review={undefined}
        rowExtensions={{ isFieldActive: (row, fieldId) => row.rowId === 'b' && fieldId === 'quantity' }}
      />,
    );
    await waitFor(() => expect(container.querySelector('.ag-row[row-id="b"] [data-field-id]')).toBeTruthy());
    const active = container.querySelectorAll('[data-field-id][data-active="true"]');
    expect(active.length).toBeGreaterThan(0);
    active.forEach((el) => {
      expect(el.getAttribute('data-field-id')).toBe('quantity');
      expect(el.closest('.ag-row')?.getAttribute('row-id')).toBe('b');
    });
  });
  it('reports which field took focus inside a line', async () => {
    const focused: Array<[string, string | undefined]> = [];
    const { container } = render(
      <LineItemEditor
        invoice={invoice}
        review={undefined}
        rowExtensions={{ onRowFocus: (row, fieldId) => focused.push([row.rowId, fieldId]) }}
      />,
    );
    await waitFor(() => expect(container.querySelector('.ag-row[row-id="b"] [data-field-id]')).toBeTruthy());
    const field = container.querySelector('.ag-row[row-id="b"] [data-field-id="quantity"]') as HTMLElement;
    expect(field).toBeTruthy();
    fireEvent.focus(field);
    expect(focused.at(-1)).toEqual(['b', 'quantity']);
    fireEvent.focus(container.querySelector('.ag-row[row-id="b"]') as HTMLElement);
    expect(focused.at(-1)).toEqual(['b', undefined]);
  });
  it('shows action descriptions and separates host items from the built-in Delete line', async () => {
    const { container } = render(
      <LineItemEditor
        invoice={invoice}
        review={undefined}
        rowExtensions={{
          actions: () => [
            {
              id: 'addon',
              label: 'Add-on charge',
              icon: 'plus',
              description: 'Add a charge to this line.',
              onSelect: () => undefined,
            },
          ],
        }}
      />,
    );
    await openMenu(container, 1);
    expect(await screen.findByText('Add a charge to this line.')).toBeTruthy();
    expect(document.querySelector('.lp-dropdown-menu__separator')).toBeNull();
  });

  it('shows a field prefix before the value and the indicator after the line number', async () => {
    const { container } = render(
      <LineItemEditor
        invoice={invoice}
        rowExtensions={{
          fieldPrefix: (row, fieldId) => (row.rowId === 'b' && fieldId === 'extendedPrice' ? '(-)' : undefined),
          indicators: (row) => (row.rowId === 'b' ? [{ id: 'r', icon: 'arrow-rotate-left', label: 'Return' }] : []),
        }}
      />,
    );
    await waitFor(() => expect(container.querySelector('[data-prefix-for="extendedPrice"]')).toBeTruthy());
    expect(container.querySelectorAll('[data-prefix-for="extendedPrice"]')).toHaveLength(1);
    const indicators = screen.getByRole('img', { name: 'Line 2: Return' }).closest('.leapfrog-line-item-indicators');
    expect(indicators?.previousElementSibling?.className).toBe('leapfrog-line-item-numberline');
  });
  it('renders nothing for rows without an indicator', async () => {
    const { container } = render(
      <LineItemEditor
        invoice={invoice}
        rowExtensions={{
          indicators: (row) => (row.rowId === 'b' ? [{ id: 'r', icon: 'arrow-rotate-left', label: 'Return' }] : []),
        }}
      />,
    );
    await waitFor(() => expect(container.querySelector('.ag-row[row-id="b"] .leapfrog-line-item-indicators')).toBeTruthy());
    expect(container.querySelector('.ag-row[row-id="a"] .leapfrog-line-item-indicators')).toBeNull();
  });
  it('tints every part of the host-active line', async () => {
    const { container } = render(
      <LineItemEditor invoice={invoice} rowExtensions={{ isRowActive: (row) => row.rowId === 'a' }} />,
    );
    await waitFor(() => expect(container.querySelector('.ag-row.leapfrog-line-item-row-active')).toBeTruthy());
    container.querySelectorAll('.ag-row[row-id]').forEach((element) => {
      expect(element.classList.contains('leapfrog-line-item-row-active')).toBe(element.getAttribute('row-id') === 'a');
    });
  });
  it('moves the host-active tint when isRowActive changes', async () => {
    const { container, rerender } = render(
      <LineItemEditor invoice={invoice} rowExtensions={{ isRowActive: (row) => row.rowId === 'a' }} />,
    );
    await waitFor(() => expect(container.querySelector('.ag-row.leapfrog-line-item-row-active')).toBeTruthy());
    rerender(<LineItemEditor invoice={invoice} rowExtensions={{ isRowActive: (row) => row.rowId === 'b' }} />);
    await waitFor(() => {
      const tinted = Array.from(container.querySelectorAll('.ag-row.leapfrog-line-item-row-active'));
      expect(tinted.length).toBeGreaterThan(0);
      tinted.forEach((element) => expect(element.getAttribute('row-id')).toBe('b'));
    });
  });
});

function MismatchHost({ check }: Readonly<{ check: LineItemRowExtensions['mathMismatch'] }>) {
  const review = useLineItemReviewState();
  return <LineItemEditor invoice={invoice} review={review} rowExtensions={{ mathMismatch: check }} />;
}
describe('LineItemEditor host mismatch (rowExtensions.mathMismatch)', () => {
  afterEach(cleanup);
  it('offers Confirm only on the lines the host marks as mismatched', async () => {
    const { container } = render(<MismatchHost check={(row) => row.rowId === 'b'} />);
    await waitFor(() => expect(container.querySelector('[aria-label="Confirm line 2 correctness"]')).toBeTruthy());
    expect(container.querySelector('[aria-label="Confirm line 1 correctness"]')).toBeNull();
  });
  it('replaces the built-in check: a line whose amounts disagree is clean when the host says so', async () => {
    const mismatched = {
      lineItems: [{ ...lineItems[0], extendedPrice: 99 }],
    } as unknown as InvoiceLineItemSource;
    function Built({ check }: Readonly<{ check?: LineItemRowExtensions['mathMismatch'] }>) {
      const review = useLineItemReviewState();
      return <LineItemEditor invoice={mismatched} review={review} rowExtensions={check ? { mathMismatch: check } : {}} />;
    }
    const builtIn = render(<Built />);
    await waitFor(() => expect(builtIn.container.querySelector('[aria-label="Confirm line 1 correctness"]')).toBeTruthy());
    builtIn.unmount();
    const host = render(<Built check={() => false} />);
    await waitFor(() => expect(host.container.querySelector('.leapfrog-line-item-number')).toBeTruthy());
    expect(host.container.querySelector('[aria-label="Confirm line 1 correctness"]')).toBeNull();
  });
  it('passes the line values to the host check and clears the mismatch once the line is confirmed', async () => {
    const seen: number[] = [];
    const { container } = render(
      <MismatchHost
        check={(row) => {
          seen.push(Number(row.values.quantity));
          return row.rowId === 'a';
        }}
      />,
    );
    await waitFor(() => expect(container.querySelector('[aria-label="Confirm line 1 correctness"]')).toBeTruthy());
    expect(seen).toContain(2);
    fireEvent.click(container.querySelector('[aria-label="Confirm line 1 correctness"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[aria-label="Confirm line 1 correctness"]')).toBeNull());
  });
});
describe('LineItemEditor Enter in a line cell', () => {
  afterEach(cleanup);
  function EnterHost() {
    const review = useLineItemReviewState();
    return <LineItemEditor invoice={invoice} review={review} />;
  }
  it('applies the typed value on Enter and keeps focus in the cell', async () => {
    render(<EnterHost />);
    const input = (await screen.findByLabelText('Unit Price, line 1')) as HTMLInputElement;
    input.focus();
    fireEvent.change(input, { target: { value: '7' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() =>
      expect((screen.getByLabelText('Unit Price, line 1') as HTMLInputElement).value).toBe('7'),
    );
    expect(document.activeElement).toBe(screen.getByLabelText('Unit Price, line 1'));
  });
  it('keeps focus on the next field after Tab applies a value', async () => {
    render(<EnterHost />);
    const price = (await screen.findByLabelText('Unit Price, line 1')) as HTMLInputElement;
    const nextField = screen.getByLabelText('Qty, line 2') as HTMLInputElement;
    price.focus();
    fireEvent.change(price, { target: { value: '8' } });
    fireEvent.blur(price, { relatedTarget: nextField });
    nextField.focus();
    await waitFor(() =>
      expect((screen.getByLabelText('Unit Price, line 1') as HTMLInputElement).value).toBe('8'),
    );
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Qty, line 2')));
  });
  it('leaves Tab to the browser: AG Grid does not cancel it in a line cell', async () => {
    render(<EnterHost />);
    const price = (await screen.findByLabelText('Unit Price, line 1')) as HTMLInputElement;
    price.focus();
    const notCancelled = fireEvent.keyDown(price, { key: 'Tab' });
    expect(notCancelled).toBe(true);
  });
  it('leaves AG Grid its own Tab handling outside line cells and strips (headers, filters)', async () => {
    const { container } = render(<EnterHost />);
    await screen.findByLabelText('Unit Price, line 1');
    const root = container.querySelector('[data-line-item-grid]') as HTMLElement;
    const keyDownOn = (className: string) => {
      const target = document.createElement('div');
      target.className = className;
      root.appendChild(target);
      const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      return (event as unknown as Record<string, unknown>).__ag_Grid_Stop_Propagation;
    };
    expect(keyDownOn('ag-header-cell')).toBeUndefined();
    expect(keyDownOn('ag-floating-filter')).toBeUndefined();
    expect(keyDownOn('ag-cell')).toBe(true);
    expect(keyDownOn('ag-full-width-row')).toBe(true);
  });
  it('does not pull focus back after the reviewer clicks elsewhere', async () => {
    render(<EnterHost />);
    const price = (await screen.findByLabelText('Unit Price, line 1')) as HTMLInputElement;
    const nextField = screen.getByLabelText('Qty, line 2') as HTMLInputElement;
    price.focus();
    fireEvent.change(price, { target: { value: '8' } });
    fireEvent.blur(price, { relatedTarget: nextField });
    // The reviewer then clicks blank page space: the pending focus move is forgotten.
    fireEvent.pointerDown(document.body);
    (document.activeElement as HTMLElement | null)?.blur();
    await waitFor(() => expect((screen.getByLabelText('Unit Price, line 1') as HTMLInputElement).value).toBe('8'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.activeElement).toBe(document.body);
  });
  it('ignores Enter while composing (IME) and does not apply the value', async () => {
    render(<EnterHost />);
    const input = (await screen.findByLabelText('Unit Price, line 1')) as HTMLInputElement;
    input.focus();
    fireEvent.change(input, { target: { value: '9' } });
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    expect(screen.getByLabelText('Unit Price, line 1')).toBe(input);
  });
});
