import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { QuietGridCellSelectTrigger, QuietGridCellSelectEditor } from './QuietGridCellSelect';

const UOM_OPTIONS = [
  { value: 'cs', label: 'CS' , supportingText: 'Case' },
  { value: 'ea', label: 'EA', supportingText: 'Each' },
  { value: 'bx', label: 'BX', supportingText: 'Box' },
  { value: 'pk', label: 'PK', supportingText: 'Pack' },
];

const meta: Meta<typeof QuietGridCellSelectTrigger> = {
  title: 'Molecules/GridCellEditors/QuietGridCellSelect/React',
  component: QuietGridCellSelectTrigger,
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component: `
## QuietGridCellSelect
A quiet selection trigger for a grid cell, plus the single-select surface a popup editor hosts.

- **QuietGridCellSelectTrigger** — resting cell content: plain text with a chevron; hover/focus reveal a hairline
  outline. The application starts the popup editor — the trigger never owns placement or writes.
- **QuietGridCellSelectEditor** — immediate-selection single select (built on \`LargeDataSelect\`). Choosing an
  option calls \`onCommit\` **once**; dismissal (Escape, Tab, outside click, popup teardown) calls \`onDismiss\`
  **once** and never commits.

### React
\`\`\`tsx
import {
  QuietGridCellSelectTrigger,
  QuietGridCellSelectEditor,
} from '@procurementpartners/lp-ui-components/GridCellEditors';

<QuietGridCellSelectTrigger label="UOM" value="CS" expanded={open} onClick={openEditor} />
<QuietGridCellSelectEditor
  label="UOM"
  options={options}
  selectedValues={['cs']}
  onCommit={(option) => save(option.value)}
  onDismiss={closeEditor}
/>
\`\`\`
        `,
      },
    },
  },
};
export default meta;
type Story = StoryObj<typeof QuietGridCellSelectTrigger>;

export const Trigger: Story = {
  render: () => (
    <div style={{ width: 160, height: 42 }}>
      <QuietGridCellSelectTrigger label="UOM" value="CS" />
    </div>
  ),
};

export const TriggerEmpty: Story = {
  name: 'Trigger (no value)',
  render: () => (
    <div style={{ width: 160, height: 42 }}>
      <QuietGridCellSelectTrigger label="GL Code" placeholder="Unassigned" />
    </div>
  ),
};

export const TriggerAttention: Story = {
  name: 'Trigger (attention)',
  render: () => (
    <div style={{ width: 200, height: 42 }}>
      <QuietGridCellSelectTrigger
        label="GL Code"
        value="6000 · Supplies"
        attention={{ description: 'Suggested from vendor history. Confirm before submitting.' }}
      />
    </div>
  ),
};

export const TriggerDisabled: Story = {
  name: 'Trigger (disabled)',
  render: () => (
    <div style={{ width: 160, height: 42 }}>
      <QuietGridCellSelectTrigger label="UOM" value="CS" disabled />
    </div>
  ),
};

/** Trigger and editor together: click the cell to open the editor, pick to commit, Escape to dismiss. */
export const TriggerAndEditor: Story = {
  name: 'Trigger + editor (interactive)',
  render: () => {
    function Demo() {
      const [value, setValue] = useState('cs');
      const [open, setOpen] = useState(false);
      const current = UOM_OPTIONS.find((o) => o.value === value)?.label;
      return (
        <div style={{ width: 260, minHeight: 320 }}>
          <div style={{ height: 42, marginBottom: 8 }}>
            <QuietGridCellSelectTrigger
              label="UOM"
              value={current}
              expanded={open}
              onClick={() => setOpen((o) => !o)}
            />
          </div>
          {open && (
            <QuietGridCellSelectEditor
              label="UOM"
              options={UOM_OPTIONS}
              selectedValues={[value]}
              onCommit={(option) => {
                setValue(option.value);
                setOpen(false);
              }}
              onDismiss={() => setOpen(false)}
            />
          )}
          <p style={{ marginTop: 16, fontSize: 12, color: '#525b75' }}>Committed value: {value}</p>
        </div>
      );
    }
    return <Demo />;
  },
};

export const EditorLoading: Story = {
  name: 'Editor (loading)',
  render: () => (
    <div style={{ width: 260, minHeight: 200 }}>
      <QuietGridCellSelectEditor label="Vendor" options={[]} state="loading" onCommit={() => {}} />
    </div>
  ),
};

export const EditorEmpty: Story = {
  name: 'Editor (empty)',
  render: () => (
    <div style={{ width: 260, minHeight: 200 }}>
      <QuietGridCellSelectEditor label="Vendor" options={[]} state="empty" onCommit={() => {}} />
    </div>
  ),
};
