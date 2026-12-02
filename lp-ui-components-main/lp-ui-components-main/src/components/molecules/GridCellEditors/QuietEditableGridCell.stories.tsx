import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { QuietEditableGridCell } from './QuietEditableGridCell';
import type { QuietEditableGridCellProps } from './QuietEditableGridCell';

const meta: Meta<typeof QuietEditableGridCell> = {
  title: 'Molecules/GridCellEditors/QuietEditableGridCell/React',
  component: QuietEditableGridCell,
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component: `
## QuietEditableGridCell
An always-visible, visually quiet native input for dense tabular surfaces (grid cells, line-item rows).
At rest it reads as plain cell text. Hover reveals a hairline outline, focus shows the primary ring, and
\`stroke\` / \`invalid\` give a persistent semantic outline. A fixed 15px leading slot can carry a non-colour
indicator (confidence mark, attention symbol) without shifting the value.

### React
\`\`\`tsx
import { QuietEditableGridCell } from '@procurementpartners/lp-ui-components/GridCellEditors';

<QuietEditableGridCell label="Quantity" numeric value={qty} onChange={onChange} />
<QuietEditableGridCell
  label="Unit price"
  numeric
  invalid
  errorText="Must be positive"
  indicator={{ label: 'Low confidence', tone: 'warning' }}
/>
\`\`\`

### Props
| Prop | Type | Default | Description |
|---|---|---|---|
| label | string | — | Accessible name of the edited column/value (required) |
| indicator | \`{ label, tone?, symbol?, preserveChildSemantics? }\` | — | Non-colour signal in the leading slot |
| stroke | \`'warning' \\| 'danger'\` | — | Persistent semantic outline (invalid wins) |
| invalid / errorText | boolean / string | — | Invalid state and the announced recovery text |
| numeric | boolean | false | Right-align with tabular numerals |
| monospace | boolean | false | Compact monospace for ids / codes |
| reserveIndicatorSpace | boolean | true | Keep the 15px slot when there is no indicator |
| selectValueOnFocus | boolean | text-like inputs | Select the whole value on first focus |

Styles are injected inline (once per document / shadow root); the rules use the design-system class names
(\`quiet-editable-grid-cell*\`) on lp-ui-components tokens.
        `,
      },
    },
  },
};
export default meta;
type Story = StoryObj<typeof QuietEditableGridCell>;

/** Controlled wrapper so the stories are actually editable. */
function Editable(props: Omit<QuietEditableGridCellProps, 'value' | 'onChange'> & { initial: string }) {
  const { initial, ...rest } = props;
  const [value, setValue] = useState(initial);
  return (
    <div style={{ width: 220 }}>
      <QuietEditableGridCell {...rest} value={value} onChange={(e) => setValue(e.target.value)} />
    </div>
  );
}

export const Text: Story = {
  render: () => <Editable label="Description" initial="Nitrile Gloves, Large" />,
};

export const Numeric: Story = {
  render: () => <Editable label="Quantity" numeric initial="1,250.00" />,
};

export const Monospace: Story = {
  render: () => <Editable label="SKU" monospace initial="GLV-100-L" />,
};

export const WithIndicator: Story = {
  name: 'With indicator (confidence)',
  render: () => (
    <div style={{ display: 'grid', gap: 8 }}>
      <Editable label="Quantity" numeric initial="4" indicator={{ label: 'Low confidence', tone: 'danger' }} />
      <Editable label="Unit price" numeric initial="12.5" indicator={{ label: 'Medium confidence', tone: 'warning' }} />
      <Editable label="Extended" numeric initial="50" indicator={{ label: 'Verified', tone: 'success' }} />
      <Editable label="Description" initial="No indicator (slot stays reserved)" />
    </div>
  ),
};

export const Strokes: Story = {
  render: () => (
    <div style={{ display: 'grid', gap: 8 }}>
      <Editable label="Warning stroke" initial="Needs a look" stroke="warning" />
      <Editable label="Danger stroke" initial="Likely wrong" stroke="danger" />
    </div>
  ),
};

export const Invalid: Story = {
  render: () => (
    <Editable label="Unit price" numeric initial="-3" invalid errorText="Unit price must be positive." />
  ),
};

export const Disabled: Story = {
  render: () => <Editable label="Extended" numeric initial="50.00" disabled />,
};

export const NoIndicatorSpace: Story = {
  name: 'Reclaimed indicator slot',
  render: () => <Editable label="Notes" initial="Slot reclaimed" reserveIndicatorSpace={false} />,
};

/** The intended habitat: quiet cells in dense rows, so the grid reads as a table until a cell is touched. */
export const InGridRows: Story = {
  name: 'In grid rows',
  render: () => (
    <table style={{ borderCollapse: 'collapse', width: 640, fontSize: 13 }}>
      <thead>
        <tr style={{ textAlign: 'left', background: '#f8fafc' }}>
          {['SKU', 'Description', 'Qty', 'Unit price'].map((h) => (
            <th key={h} style={{ padding: '6px 8px', borderBottom: '1px solid #e3e6ed' }}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {[
          ['GLV-100', 'Nitrile Gloves', '4', '12.50'],
          ['PT-220', 'Paper Towels', '2', '18.00'],
          ['HS-050', 'Hand Sanitizer', '10', '3.25'],
        ].map((row, r) => (
          <tr key={row[0]}>
            <td style={{ borderBottom: '1px solid #e3e6ed' }}>
              <Editable label={`SKU row ${r + 1}`} monospace initial={row[0]} reserveIndicatorSpace={false} />
            </td>
            <td style={{ borderBottom: '1px solid #e3e6ed' }}>
              <Editable label={`Description row ${r + 1}`} initial={row[1]} reserveIndicatorSpace={false} />
            </td>
            <td style={{ borderBottom: '1px solid #e3e6ed' }}>
              <Editable
                label={`Qty row ${r + 1}`}
                numeric
                initial={row[2]}
                indicator={r === 1 ? { label: 'Low confidence', tone: 'danger' } : undefined}
              />
            </td>
            <td style={{ borderBottom: '1px solid #e3e6ed' }}>
              <Editable label={`Unit price row ${r + 1}`} numeric initial={row[3]} reserveIndicatorSpace={false} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  ),
};
