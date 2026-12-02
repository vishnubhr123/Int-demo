import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { LineItemEditor, type BulkRemoveAction, type LineItemEditorProps } from './LineItemEditor';
import { useLineItemReviewState } from './useLineItemReviewState';
import type { InvoiceLineItemSource } from './types';
import type { FieldDescriptor, GenericGridRow, SemanticsConfig } from './schema';
import type { LineItemRowContext } from './rowExtensions';
import type { SelectOption } from '../../atoms/SingleSelect';

const uomOptions: SelectOption[] = [
  { value: 'EA', label: 'EA' },
  { value: 'CS', label: 'CS' },
  { value: 'BX', label: 'BX' },
  { value: 'LB', label: 'LB' },
];

const glCodeOptions: SelectOption[] = [
  { value: '5000', label: '5000' },
  { value: '6000', label: '6000' },
  { value: '7000', label: '7000' },
];

/** A clean invoice with no OCR flags and consistent math. */
const cleanInvoice: InvoiceLineItemSource = {
  lineItems: [
    {
      rowId: '1',
      lineNumber: 1,
      itemName: 'Nitrile Gloves',
      itemNumber: 'GLV-100',
      uom: 'CS',
      quantity: 4,
      unitPrice: 12.5,
      extendedPrice: 50,
      glCode: '6000',
    },
    {
      rowId: '2',
      lineNumber: 2,
      itemName: 'Paper Towels',
      itemNumber: 'PT-220',
      uom: 'CS',
      quantity: 2,
      unitPrice: 18,
      extendedPrice: 36,
      glCode: '6000',
    },
    {
      rowId: '3',
      lineNumber: 3,
      itemName: 'Hand Sanitizer',
      itemNumber: 'HS-050',
      uom: 'EA',
      quantity: 10,
      unitPrice: 3.25,
      extendedPrice: 32.5,
      glCode: '6000',
    },
  ],
};

/** OCR confidence flags on some cells and a math mismatch on line 3. */
const flaggedInvoice: InvoiceLineItemSource = {
  lineItems: [
    {
      rowId: '1',
      lineNumber: 1,
      itemName: 'Nitrile Gloves',
      itemNumber: 'GLV-100',
      uom: 'CS',
      quantity: 4,
      unitPrice: 12.5,
      extendedPrice: 50,
      glCode: '6000',
    },
    {
      rowId: '2',
      lineNumber: 2,
      itemName: 'Paper Towls',
      itemNumber: 'PT-220',
      uom: 'CS',
      quantity: 2,
      unitPrice: 18,
      extendedPrice: 36,
      glCode: '6000',
    },
    {
      rowId: '3',
      lineNumber: 3,
      itemName: 'Hand Sanitizer',
      itemNumber: 'HS-050',
      uom: 'EA',
      quantity: 10,
      unitPrice: 3.25,
      extendedPrice: 40,
      glCode: '6000',
    },
  ],
  ocrGroups: [
    { confidence: { itemName: 'high', quantity: 'high' } },
    { confidence: { itemName: 'low', uom: 'medium' } },
    { confidence: { unitPrice: 'medium' } },
  ],
};

/** Catch-weight lines: the optional Catch Weight column appears only while a line carries a value. */
const catchweightInvoice: InvoiceLineItemSource = {
  lineItems: [
    {
      rowId: '1',
      lineNumber: 1,
      itemName: 'Chicken breast, boneless',
      itemNumber: 'CHK-10',
      uom: 'CS',
      quantity: 2,
      catchweightQuantity: 38.4,
      unitPrice: 2.5,
      extendedPrice: 96,
      glCode: '5000',
    },
    {
      rowId: '2',
      lineNumber: 2,
      itemName: 'Ground beef 80/20',
      itemNumber: 'GB-80',
      uom: 'CS',
      quantity: 1,
      catchweightQuantity: 20.1,
      unitPrice: 3.1,
      extendedPrice: 62.31,
      glCode: '5000',
    },
  ],
};

/** A custom, non-invoice schema: any platform's line-item shape renders without code changes. */
const orderFields: FieldDescriptor[] = [
  { id: 'product', label: 'Product', kind: 'text', flex: true, required: true, width: 220, floor: 160 },
  { id: 'department', label: 'Department', kind: 'text', width: 140, floor: 110 },
  { id: 'cases', label: 'Cases', kind: 'number', required: true, width: 90, floor: 70 },
  { id: 'cost', label: 'Unit Cost', shortLabel: 'Cost', kind: 'number', width: 110, floor: 90, shortFloor: 70 },
  {
    id: 'total',
    label: 'Line Total',
    shortLabel: 'Total',
    kind: 'number',
    role: 'subtotalSource',
    editable: false,
    width: 120,
    floor: 100,
  },
];
const orderSemantics: SemanticsConfig = {
  derivedCheck: { factors: ['cases', 'cost'], equals: 'total', tolerance: 0.01 },
  attentionField: 'total',
  layout: { pairs: [['cases', 'cost']] },
};
const orderSource = {
  lineItems: [
    { rowId: 'a', lineNumber: 1, product: 'Apples, Gala', department: 'Produce', cases: 4, cost: 9.5, total: 38 },
    { rowId: 'b', lineNumber: 2, product: 'Whole milk, gallon', department: 'Dairy', cases: 2, cost: 12, total: 30 },
  ],
} as unknown as InvoiceLineItemSource;

/** Story args, mapped onto props in the harness. */
interface StoryArgs {
  /** No review session: read-only. */
  readOnly: boolean;
  /** Seed for the in-canvas container width input, in px. */
  initialWidth: number;
}

/**
 * Renders the editor inside a container whose width is set from an in-canvas input, so every rung of the width
 * continuum can be checked by typing a width. The live plan tier is shown next to it.
 */
function Harness({
  invoice,
  readOnly,
  initialWidth,
  fields,
  semantics,
  confidenceMarks,
}: StoryArgs & {
  invoice: InvoiceLineItemSource;
  fields?: FieldDescriptor[];
  semantics?: SemanticsConfig;
  confidenceMarks?: NonNullable<LineItemEditorProps['confidenceMarks']>;
}) {
  const review = useLineItemReviewState();
  const [width, setWidth] = useState<number>(initialWidth);
  const [tier, setTier] = useState<string>('');
  const observe = (node: HTMLDivElement | null) => {
    if (!node) return;
    const read = () => setTier(node.querySelector<HTMLElement>('.leapfrog-line-item-grid')?.dataset.tier ?? '');
    new MutationObserver(read).observe(node, { subtree: true, attributes: true, attributeFilter: ['data-tier'] });
    read();
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
        <label htmlFor="lp-line-item-editor-width" style={{ color: '#525b75' }}>
          Container width
        </label>
        <input
          id="lp-line-item-editor-width"
          type="number"
          min={0}
          value={width}
          onChange={(event) => setWidth(Number(event.target.value) || 0)}
          style={{ width: 90, padding: '4px 8px', border: '1px solid #cbd0dd', borderRadius: 6, font: 'inherit' }}
        />
        <span style={{ color: '#8a94ad' }}>px</span>
        {tier && <span style={{ color: '#005390', fontWeight: 700 }}>{tier}</span>}
      </div>
      <div ref={observe} style={{ width, border: '1px dashed #cbd0dd', padding: 8 }}>
        <LineItemEditor
          invoice={invoice}
          review={readOnly ? undefined : review}
          uomOptions={uomOptions}
          glCodeOptions={glCodeOptions}
          fields={fields}
          semantics={semantics}
          confidenceMarks={confidenceMarks}
          onAddLine={() => undefined}
        />
      </div>
    </div>
  );
}

const meta: Meta<StoryArgs> = {
  title: 'Organisms/LineItemEditor/React',
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component: `
## LineItemEditor

The line-item review component: a schema-driven, plan-driven AG Grid editor. It measures its own container and
degrades through the width continuum, so it fills whatever width its parent gives it. Type a width in the
**Container width** input to see each rung: declared widths, floors, short headers, Qty · UOM merged, chips under
the description, and stacked records.

- Omit \`review\` for read-only. Pass \`useLineItemReviewState()\` for editing, OCR flags, confirm, remove and undo,
  "Add a line", and bulk delete.
- Columns default to the invoice preset. Pass \`fields\` (and optional \`semantics\`) for any platform's line-item shape.

\`\`\`tsx
import { LineItemEditor, useLineItemReviewState } from '@procurementpartners/lp-ui-components/LineItemEditor';

const review = useLineItemReviewState();
<LineItemEditor invoice={invoice} review={review} uomOptions={uom} glCodeOptions={gl} onAddLine={persist} />
\`\`\`
        `,
      },
    },
  },
  argTypes: {
    readOnly: { control: 'boolean' },
    initialWidth: { control: { type: 'number', min: 200, max: 1600, step: 10 } },
  },
};
export default meta;
type Story = StoryObj<StoryArgs>;

/** Editable review with OCR flags and a math mismatch on line 3. Change the container width to test the continuum. */
export const Review: Story = {
  args: { readOnly: false, initialWidth: 1100 },
  render: (args) => <Harness key={args.initialWidth} {...args} invoice={flaggedInvoice} />,
};

/** The same review at a mid width: labelled fields, Qty · UOM merged, chips under the description. */
export const ReviewMid: Story = {
  name: 'Review at 700px',
  args: { readOnly: false, initialWidth: 700 },
  render: (args) => <Harness key={args.initialWidth} {...args} invoice={flaggedInvoice} />,
};

/** The same review in a narrow pane: stacked records. */
export const ReviewNarrow: Story = {
  name: 'Review at 420px',
  args: { readOnly: false, initialWidth: 420 },
  render: (args) => <Harness key={args.initialWidth} {...args} invoice={flaggedInvoice} />,
};

/**
 * Display-only confidence marks (`confidenceMarks`): the cell gets the warning outline and a tooltip, and the row offers
 * no Confirm action. Hover or focus the outlined Qty and Extended cells on line 1.
 */
export const ConfidenceMarks: Story = {
  args: { readOnly: false, initialWidth: 1100 },
  render: (args) => (
    <Harness
      key={args.initialWidth}
      {...args}
      invoice={cleanInvoice}
      confidenceMarks={{
        '1': {
          quantity: 'Confidence 82%, below the 90% threshold.',
          extendedPrice: 'Confidence 82%, below the 90% threshold.',
        },
      }}
    />
  ),
};
/** No `review`: read-only values, no inputs, menus or footer. */
export const ReadOnly: Story = {
  args: { readOnly: true, initialWidth: 1100 },
  render: (args) => <Harness key={args.initialWidth} {...args} invoice={cleanInvoice} />,
};

/** Catch-weight lines add the optional Catch Weight column. */
export const CatchWeight: Story = {
  args: { readOnly: false, initialWidth: 1200 },
  render: (args) => <Harness key={args.initialWidth} {...args} invoice={catchweightInvoice} />,
};

/** No lines: the empty state with "Add a line". */
export const Empty: Story = {
  args: { readOnly: false, initialWidth: 900 },
  render: (args) => <Harness key={args.initialWidth} {...args} invoice={{ lineItems: [] }} />,
};

/** A custom, non-invoice schema with its own derived check (line 2 does not add up). */
export const CustomSchema: Story = {
  args: { readOnly: false, initialWidth: 900 },
  render: (args) => (
    <Harness key={args.initialWidth} {...args} invoice={orderSource} fields={orderFields} semantics={orderSemantics} />
  ),
};

/**
 * Zero-line cases: a normal line, Qty 0, a blank Qty (mistaken extraction), a catch-weight line with Qty 0 that bills
 * on weight, and an Extended of 0.
 */
const zeroLinesInvoice: InvoiceLineItemSource = {
  lineItems: [
    { rowId: 'z1', lineNumber: 1, itemName: 'Nitrile Gloves', itemNumber: 'GLV-100', uom: 'CS', quantity: 4, unitPrice: 12.5, extendedPrice: 50, glCode: '6000' },
    { rowId: 'z2', lineNumber: 2, itemName: 'Paper Towels', itemNumber: 'PT-220', uom: 'CS', quantity: 0, unitPrice: 18, extendedPrice: 18, glCode: '6000' },
    { rowId: 'z3', lineNumber: 3, itemName: 'Blank quantity line', itemNumber: 'XX-000', uom: 'EA', quantity: null, unitPrice: 3.25, extendedPrice: 32.5, glCode: '6000' },
    { rowId: 'z4', lineNumber: 4, itemName: 'Chicken breast (catch weight)', itemNumber: 'CHK-10', uom: 'CS', quantity: 0, catchweightQuantity: 38.4, unitPrice: 2.5, extendedPrice: 96, glCode: '5000' },
    { rowId: 'z5', lineNumber: 5, itemName: 'Free sample', itemNumber: 'SMP-01', uom: 'EA', quantity: 1, unitPrice: 0, extendedPrice: 0, glCode: '6000' },
  ],
};

/** The LP.Invoices rule: Qty 0 or blank (unless a catch weight above 0 is billed), or Extended 0. */
function hostIsZeroLine(row: GenericGridRow): boolean {
  const qty = row.quantity as number | null | undefined;
  const cw = row.catchweightQuantity as number | null | undefined;
  const badQty = (qty === null || qty === undefined || qty === 0) && !(typeof cw === 'number' && cw > 0);
  return badQty || row.extendedPrice === 0;
}

interface BulkRemoveCall {
  rowIds: string[];
  action: BulkRemoveAction;
}

/** Host harness for `bulkRemove` actions and the `isZeroLine` / `zeroLineHint` pair. */
function ZeroLineRuleHarness({ hostRule, width }: Readonly<{ hostRule: boolean; width: number }>) {
  const review = useLineItemReviewState();
  const [calls, setCalls] = useState<BulkRemoveCall[]>([]);
  const [lastZero, setLastZero] = useState<string[]>([]);
  const removeRows = (rowIds: string[], action: BulkRemoveAction) => {
    rowIds.forEach((rowId) => review.removeRow(rowId));
    setCalls((list) => [{ rowIds, action }, ...list].slice(0, 6));
    if (action === 'zero') setLastZero(rowIds);
  };
  const undoAll = () => {
    lastZero.forEach((rowId) => review.undoRemoveRow(rowId));
    setLastZero([]);
  };
  const rule = hostRule
    ? { isZeroLine: hostIsZeroLine, zeroLineHint: 'quantity of 0 or missing, or extended price of 0' }
    : {};
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, width }}>
      <LineItemEditor
        invoice={zeroLinesInvoice}
        review={review}
        uomOptions={uomOptions}
        glCodeOptions={glCodeOptions}
        showCatchweight
        bulkRemove={{ removeRows }}
        {...rule}
      />
      {lastZero.length > 0 && (
        <output style={{ display: 'flex', gap: 12, alignItems: 'center', fontSize: 13 }}>
          <span>
            {lastZero.length} {lastZero.length === 1 ? 'line' : 'lines'} removed
          </span>
          <button type="button" onClick={undoAll}>
            Undo all
          </button>
        </output>
      )}
      <div style={{ fontSize: 12, fontFamily: 'monospace', color: '#525b75' }}>
        <strong>removeRows calls (newest first)</strong>
        {calls.length === 0 ? (
          <div>none yet</div>
        ) : (
          <ol data-testid="remove-rows-log" style={{ margin: '4px 0 0', paddingLeft: 20 }}>
            {calls.map((call, index) => (
              <li key={`${index}-${call.action}`}>
                removeRows([{call.rowIds.map((id) => `'${id}'`).join(', ')}], '{call.action}')
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

/**
 * `bulkRemove` action and the host zero-line rule (`isZeroLine` + `zeroLineHint`).
 *
 * - The log under the grid shows each `removeRows(rowIds, action)` call: Delete line from a row menu gives `'row'`,
 *   Delete all lines gives `'all'`, Delete zero lines gives `'zero'`.
 * - **hostRule off** (default rule): Delete zero lines targets lines 2, 4 and 5 (Qty or Extended is 0). The blank-Qty
 *   line 3 is missed and the catch-weight line 4 is included. Hint: "quantity or extended price of 0".
 * - **hostRule on**: targets lines 2, 3 and 5; line 4 bills on weight and is kept. Hint: the host text.
 * - After Delete zero lines, the host shows a count with **Undo all** (built in the story, not the library).
 */
export const ZeroLineRule: StoryObj<{ hostRule: boolean; width: number }> = {
  name: 'Bulk remove and zero-line rule',
  args: { hostRule: true, width: 1200 },
  argTypes: {
    hostRule: { control: 'boolean', description: 'Pass isZeroLine + zeroLineHint (off = default rule)' },
    width: { control: { type: 'number', min: 200, max: 1600, step: 50 } },
  },
  render: (args) => <ZeroLineRuleHarness key={String(args.hostRule)} hostRule={args.hostRule} width={args.width} />,
};

/** The full-width strip the host renders under an opened line. */
function hostStrip(row: LineItemRowContext, isOpen: boolean) {
  if (!isOpen) return null;
  return (
    <div style={{ padding: '6px 8px', border: '1px solid #e3e6ed', borderRadius: 6 }}>
      Host content for line {row.lineNumber}: {String(row.values.itemName)}
    </div>
  );
}
/** Host-owned row extensions: a row-menu action with an indicator icon, and a strip opened from the row menu. */
function RowExtensionsHarness({ width }: Readonly<{ width: number }>) {
  const review = useLineItemReviewState();
  const [credits, setCredits] = useState<ReadonlySet<string>>(new Set(['2']));
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set(['1']));
  const toggle = (set: ReadonlySet<string>, id: string) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  };
  return (
    <div style={{ width }}>
      <LineItemEditor
        invoice={cleanInvoice}
        review={review}
        showGlCode={false}
        rowExtensions={{
          actions: (row) => [
            {
              id: 'credit',
              label: credits.has(row.rowId) ? 'Unmark as return / credit line' : 'Mark as return / credit line',
              icon: 'arrow-rotate-left',
              onSelect: (target) => setCredits((set) => toggle(set, target.rowId)),
            },
            {
              id: 'notes',
              label: open.has(row.rowId) ? 'Hide details' : 'Show details',
              icon: 'receipt',
              onSelect: (target) => setOpen((set) => toggle(set, target.rowId)),
            },
          ],
          indicators: (row) =>
            credits.has(row.rowId)
              ? [{ id: 'credit', icon: 'arrow-rotate-left', label: 'Return / credit line', tone: 'info' }]
              : [],
          strip: (row) => hostStrip(row, open.has(row.rowId)),
        }}
      />
    </div>
  );
}

/**
 * `rowExtensions`: hosts add row-menu items (with Font Awesome icons), indicator icons beside the line number, and a
 * full-width strip under a line, without new editor props. Line 2 is marked as a return line; line 1 has its strip open.
 */
export const RowExtensions: StoryObj<{ width: number }> = {
  args: { width: 900 },
  argTypes: { width: { control: { type: 'number', min: 200, max: 1600, step: 50 } } },
  render: (args) => <RowExtensionsHarness width={args.width} />,
};
