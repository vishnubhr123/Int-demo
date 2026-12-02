import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';
import { LineItemEditor } from './LineItemEditor';
import * as review from './lineItemReview';
import type { InvoiceLineItemSource, StructuredLineItem } from './types';

vi.mock('./lineItemReview', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./lineItemReview')>();
  return { ...actual, deriveLineItemReview: vi.fn(actual.deriveLineItemReview) };
});

const invoice: InvoiceLineItemSource = {
  lineItems: [
    { rowId: 'a', lineNumber: 1, itemName: 'Gloves', quantity: 2, unitPrice: 5, extendedPrice: 10 },
  ] as unknown as StructuredLineItem[],
};

beforeEach(() => {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    width: 1200, height: 400, top: 0, left: 0, right: 1200, bottom: 400, x: 0, y: 0, toJSON: () => ({}),
  } as DOMRect);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('LineItemEditor row memo', () => {
  it('does not re-derive rows when a read-only parent re-renders with the same invoice and no ghost rows', async () => {
    const derive = vi.mocked(review.deriveLineItemReview);
    const { container, rerender } = render(<LineItemEditor invoice={invoice} />);
    await waitFor(() => expect(container.querySelector('.ag-row')).toBeTruthy());
    const before = derive.mock.calls.length;
    rerender(<LineItemEditor invoice={invoice} />);
    rerender(<LineItemEditor invoice={invoice} />);
    expect(derive.mock.calls.length).toBe(before);
  });
});
