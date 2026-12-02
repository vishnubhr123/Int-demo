import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { EditableGridCellSelect } from './EditableGridCellSelect';
import type { EditableGridCellSelectStatus } from './EditableGridCellSelect';

const OPTIONS = [
  { value: 'cs', label: 'Case' },
  { value: 'ea', label: 'Each' },
  { value: 'bx', label: 'Box' },
];

const meta: Meta<typeof EditableGridCellSelect> = {
  title: 'Molecules/GridCellEditors/EditableGridCellSelect/React',
  component: EditableGridCellSelect,
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component: `
## EditableGridCellSelect
A dense, **staged** single-select editor for a grid cell. Picking an option only changes a draft; the value is
written when the user presses **Save** and discarded on **Cancel**. It carries the whole save lifecycle:

| status | What the user sees |
|---|---|
| \`idle\` / \`editing\` | Select + Cancel / Save (Save disabled until the draft differs) |
| \`saving\` | Controls disabled, \`aria-busy\`, button reads "Saving" |
| \`saved\` | Polite "Saved" confirmation |
| \`error\` | Select shows the error and \`errorText\`; the draft is kept so the user can retry |

### React
\`\`\`tsx
import { EditableGridCellSelect } from '@procurementpartners/lp-ui-components/GridCellEditors';

<EditableGridCellSelect
  label="UOM"
  value={row.uom}
  options={options}
  status={status}
  errorText="UOM update failed. Try again."
  onCommit={async (next) => { await save(next); }}
  onCancel={closeEditor}
/>
\`\`\`
        `,
      },
    },
  },
};
export default meta;
type Story = StoryObj<typeof EditableGridCellSelect>;

export const Editing: Story = {
  args: { label: 'UOM', value: 'cs', options: OPTIONS, status: 'editing' },
};

export const Saving: Story = {
  args: { label: 'UOM', value: 'cs', options: OPTIONS, status: 'saving' },
};

export const Saved: Story = {
  args: { label: 'UOM', value: 'ea', options: OPTIONS, status: 'saved' },
};

export const ErrorState: Story = {
  name: 'Error',
  args: {
    label: 'UOM',
    value: 'cs',
    options: OPTIONS,
    status: 'error',
    errorText: 'UOM update failed. Try again.',
  },
};

export const Disabled: Story = {
  args: { label: 'UOM', value: 'cs', options: OPTIONS, disabled: true },
};

/** A full lifecycle: Save moves to saving, then saved; choose "Box" to see the failure path. */
export const FullLifecycle: Story = {
  name: 'Full lifecycle (interactive)',
  render: () => {
    function Demo() {
      const [value, setValue] = useState('cs');
      const [status, setStatus] = useState<EditableGridCellSelectStatus>('editing');
      return (
        <div style={{ width: 280 }}>
          <EditableGridCellSelect
            label="UOM"
            value={value}
            options={OPTIONS}
            status={status}
            errorText="Box is not allowed for this vendor."
            onCommit={async (next) => {
              setStatus('saving');
              await new Promise((r) => setTimeout(r, 700));
              if (next === 'bx') {
                setStatus('error');
                return;
              }
              setValue(next);
              setStatus('saved');
            }}
            onCancel={() => setStatus('editing')}
          />
          <p style={{ marginTop: 12, fontSize: 12, color: '#525b75' }}>
            Committed: {value} · status: {status}. Pick "Box" to see the error path.
          </p>
        </div>
      );
    }
    return <Demo />;
  },
};
