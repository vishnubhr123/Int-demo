import { describe, it, expect } from 'vitest';
import {
  normalizeSchema,
  isValueEmpty,
  isColumnRequiredEmpty,
  RESERVED_ROW_KEYS,
  type FieldDescriptor,
  type GenericGridRow,
} from './schema';

const base: FieldDescriptor[] = [
  { id: 'name', label: 'Name', kind: 'text' },
  { id: 'qty', label: 'Qty', kind: 'number', required: true },
  { id: 'uom', label: 'UOM', kind: 'text', select: true },
];

describe('normalizeSchema — defaults', () => {
  it('applies per-kind width/floor, align, editable, and shortLabel defaults', () => {
    const cols = normalizeSchema(base);
    const name = cols.find((c) => c.id === 'name')!;
    const qty = cols.find((c) => c.id === 'qty')!;

    expect(name.align).toBe('left');
    expect(name.width).toBe(160);
    expect(name.floor).toBe(120);
    expect(name.shortLabel).toBe('Name');
    expect(name.editable).toBe(true);

    expect(qty.align).toBe('right'); // numeric → right
    expect(qty.width).toBe(100);
    expect(qty.floor).toBe(80);
    expect(qty.required).toBe(true);
  });

  it('honors explicit width/floor/shortLabel/align/editable overrides', () => {
    const [col] = normalizeSchema([
      {
        id: 'x',
        label: 'Extended',
        kind: 'number',
        width: 103,
        floor: 90,
        shortLabel: 'Ext',
        align: 'left',
        editable: false,
      },
    ]);
    expect(col.width).toBe(103);
    expect(col.floor).toBe(90);
    expect(col.shortLabel).toBe('Ext');
    expect(col.align).toBe('left');
    expect(col.editable).toBe(false);
  });

  it('floor defaults to width when omitted', () => {
    const [col] = normalizeSchema([{ id: 'a', label: 'A', kind: 'number', width: 70 }]);
    expect(col.floor).toBe(70);
  });

  it('marks select when `select:true` or `selectOptions` present', () => {
    const cols = normalizeSchema([
      { id: 'a', label: 'A', kind: 'text', select: true },
      { id: 'b', label: 'B', kind: 'text', selectOptions: [{ value: 'x', label: 'X' }] },
      { id: 'c', label: 'C', kind: 'text' },
    ]);
    expect(cols[0].select).toBe(true);
    expect(cols[1].select).toBe(true);
    expect(cols[2].select).toBe(false);
  });
});

describe('normalizeSchema — flex resolution', () => {
  it('derives flex as the first non-select text field when none explicit', () => {
    const cols = normalizeSchema(base);
    expect(cols.find((c) => c.id === 'name')!.flex).toBe(true);
    expect(cols.filter((c) => c.flex)).toHaveLength(1);
  });

  it('honors an explicit flex field', () => {
    const cols = normalizeSchema([
      { id: 'a', label: 'A', kind: 'text' },
      { id: 'b', label: 'B', kind: 'text', flex: true },
    ]);
    expect(cols.find((c) => c.id === 'b')!.flex).toBe(true);
    expect(cols.find((c) => c.id === 'a')!.flex).toBe(false);
  });

  it('allows a schema with no flex column (all numeric/select)', () => {
    const cols = normalizeSchema([
      { id: 'a', label: 'A', kind: 'number' },
      { id: 'b', label: 'B', kind: 'text', select: true },
    ]);
    expect(cols.some((c) => c.flex)).toBe(false);
  });
});

describe('normalizeSchema — fail loud (NFR-5/7)', () => {
  it('throws on an empty schema', () => {
    expect(() => normalizeSchema([])).toThrow(/non-empty/);
  });

  it('throws on a duplicate field id', () => {
    expect(() =>
      normalizeSchema([
        { id: 'a', label: 'A', kind: 'text' },
        { id: 'a', label: 'A2', kind: 'number' },
      ]),
    ).toThrow(/duplicate field id "a"/);
  });

  it.each(RESERVED_ROW_KEYS)('throws when a field id collides with reserved key "%s"', (key) => {
    expect(() => normalizeSchema([{ id: key, label: 'X', kind: 'text' }])).toThrow(
      /reserved row key/,
    );
  });

  it('throws when a field has no id', () => {
    // @ts-expect-error intentionally invalid
    expect(() => normalizeSchema([{ label: 'X', kind: 'text' }])).toThrow(/needs an `id`/);
  });
});

describe('isValueEmpty', () => {
  it('numeric: empty only when null', () => {
    expect(isValueEmpty(null, 'number')).toBe(true);
    expect(isValueEmpty(0, 'number')).toBe(false);
    expect(isValueEmpty(5, 'number')).toBe(false);
  });

  it('text: empty when null or blank/whitespace', () => {
    expect(isValueEmpty(null, 'text')).toBe(true);
    expect(isValueEmpty('', 'text')).toBe(true);
    expect(isValueEmpty('   ', 'text')).toBe(true);
    expect(isValueEmpty('x', 'text')).toBe(false);
  });
});

describe('isColumnRequiredEmpty', () => {
  const cols = normalizeSchema(base);
  const qty = cols.find((c) => c.id === 'qty')!;
  const name = cols.find((c) => c.id === 'name')!;

  it('true when a required field is empty', () => {
    const row: GenericGridRow = { rowId: 'r1', qty: null };
    expect(isColumnRequiredEmpty(row, qty)).toBe(true);
  });

  it('false when a required field has a value', () => {
    const row: GenericGridRow = { rowId: 'r1', qty: 3 };
    expect(isColumnRequiredEmpty(row, qty)).toBe(false);
  });

  it('false for a non-required field even when empty', () => {
    const row: GenericGridRow = { rowId: 'r1', name: '' };
    expect(isColumnRequiredEmpty(row, name)).toBe(false);
  });
});
