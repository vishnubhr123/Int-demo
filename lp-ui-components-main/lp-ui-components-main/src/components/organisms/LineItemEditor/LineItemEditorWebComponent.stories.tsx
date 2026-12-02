import { useEffect, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { registerLineItemEditorElement, LPLineItemEditorElement } from './LineItemEditorWebComponent';
import type { InvoiceLineItemSource } from './types';

registerLineItemEditorElement();

const demoInvoice: InvoiceLineItemSource = {
  lineItems: [
    { rowId: '1', lineNumber: 1, itemName: 'Nitrile Gloves', itemNumber: 'GLV-100', uom: 'CS', quantity: 4, unitPrice: 12.5, extendedPrice: 50, glCode: '6000' },
    { rowId: '2', lineNumber: 2, itemName: 'Paper Towels', itemNumber: 'PT-220', uom: 'CS', quantity: 2, unitPrice: 18, extendedPrice: 36, glCode: '6000' },
    { rowId: '3', lineNumber: 3, itemName: 'Hand Sanitizer', itemNumber: 'HS-050', uom: 'EA', quantity: 10, unitPrice: 3.25, extendedPrice: 32.5, glCode: '6000' },
  ],
};

/** Default (built-in columns), editable by default, via the `invoice` attribute. */
function DefaultDemo() {
  const containerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!containerRef.current) return;
    containerRef.current.innerHTML = '';
    const el = document.createElement('lp-line-item-editor') as LPLineItemEditorElement;
    el.setAttribute('heading', 'Line items');
    el.setAttribute('invoice', JSON.stringify(demoInvoice));
    // Editable by default — observe edits via the lp-edit CustomEvent.
    el.addEventListener('lp-edit', (e) => console.log('lp-edit', (e as CustomEvent).detail));
    containerRef.current.appendChild(el);
  }, []);
  return (
    <div style={{ padding: 20 }}>
      <h3 style={{ fontFamily: 'sans-serif', marginBottom: 12 }}>{'<lp-line-item-editor>'} — default (editable)</h3>
      <p style={{ fontFamily: 'sans-serif', fontSize: 13, color: '#525b75', marginBottom: 16 }}>
        Double-click any cell to edit. Edits fire an <code>lp-edit</code> event (see console).
      </p>
      <div ref={containerRef} />
    </div>
  );
}

const meta: Meta = {
  title: 'Organisms/LineItemEditor/Web Component',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: `
## Web Component Usage

\`<lp-line-item-editor>\` is **editable by default**. Every field is editable unless
marked \`editable: false\`. Edits fire an \`lp-edit\` CustomEvent
(\`detail: { rowId, fieldId, value }\`) and call an optional \`onEditCell\` property.
Set \`readonly\` for a non-editable table.

### Default (attribute)
\`\`\`html
<lp-line-item-editor
  heading="Line items"
  invoice='{"lineItems":[{"rowId":"1","itemName":"Widget","quantity":2,"unitPrice":3,"extendedPrice":6}]}'
></lp-line-item-editor>
\`\`\`

### Register
\`\`\`ts
import { registerLineItemEditorElement } from 'lp-ui-components';
registerLineItemEditorElement();
\`\`\`

### Attributes & properties
| Name | Kind | Description |
|------|------|-------------|
| \`invoice\` | attribute (JSON) | Invoice rows for the default columns |
| \`onEditCell\` | property | \`(rowId, fieldId, value) => void\` |
| \`readonly\` | attribute/property | Render a non-editable table |
| \`heading\` | attribute | Panel heading |
| \`hide-header\` | attribute ("true") | Hide the panel's own header (heading + subtotal) when the host supplies its own |
| \`hide-subtotal\` | attribute ("true") | Hide only the subtotal figure in the panel header |
        `,
      },
    },
  },
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;

export const Default: Story = { render: () => <DefaultDemo /> };
