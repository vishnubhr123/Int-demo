import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { MixedReadWriteDataRow } from './MixedReadWriteDataRow';

const meta: Meta<typeof MixedReadWriteDataRow> = {
  title: 'Molecules/MixedReadWriteDataRow/React',
  component: MixedReadWriteDataRow,
  parameters: {
    docs: {
      description: {
        component:
          'Design-system minimal read/write row (ap-prototype parity): values read as text and edit in place with a pencil affordance; labels can open a type menu.',
      },
    },
  },
};
export default meta;
type Story = StoryObj<typeof MixedReadWriteDataRow>;

const card: React.CSSProperties = {
  width: 420,
  border: '1px solid #e3e6ed',
  borderRadius: 6,
  padding: 6,
  boxShadow: '0 2px 6px rgba(49,55,74,0.08)',
  fontFamily: '"Nunito Sans", Arial, sans-serif',
};

/** A Vendor & Facility style card: read-only, editable, indicator, warning and value action rows. */
export const DetailsCard: Story = {
  render: () => (
    <div style={card}>
      <MixedReadWriteDataRow
        rowId="facility"
        label="Facility:"
        values={[{ value: 'AL - Pinecrest Assisted Living' }]}
        indicator={{ label: 'Matched', tone: 'success' }}
        valueAction={{ label: 'Choose facility' }}
      />
      <MixedReadWriteDataRow
        rowId="vendor"
        label="Vendor:"
        values={[{ value: 'Sysco Foods' }]}
        valueAction={{ label: 'Choose vendor' }}
        message={{
          tone: 'warning',
          text: 'Choose an available vendor. Your selection saves and runs matching checks.',
        }}
      />
      <MixedReadWriteDataRow
        rowId="department"
        label="Department:"
        values={[{ value: 'Null', placeholder: true }]}
        valueAction={{ label: 'Choose department' }}
      />
      <MixedReadWriteDataRow rowId="account" label="Account #" values={[{ value: 'ACT-06866', editable: true }]} />
    </div>
  ),
};

/** A Charge Summary style card: amounts edit in place, the entry row's label opens a type menu. */
export const ChargeSummary: Story = {
  render: function ChargeSummaryStory() {
    const [type, setType] = useState<string | null>(null);
    return (
      <div style={card}>
        <MixedReadWriteDataRow
          rowId="subtotal"
          label="Subtotal:"
          separator
          values={[{ value: '$4,366.00', numeric: true, emphasis: true }]}
        />
        <MixedReadWriteDataRow
          rowId="tax"
          label="Tax (+)"
          separator
          values={[{ value: '$305.62', numeric: true, emphasis: true, editable: true }]}
        />
        <MixedReadWriteDataRow
          rowId="charge-new"
          label={type ?? 'Select a Charge...'}
          labelPlaceholder={!type}
          labelSelectable
          labelSelectorLabel="Choose a charge type"
          labelOptions={[
            { id: 'shipping', label: 'Shipping (+)', description: 'Added to total' },
            { id: 'discount', label: 'Discount (-)', description: 'Subtracted from total' },
            { id: 'misc-adds', label: 'Misc (+)', description: 'Added to total' },
            { id: 'misc-reduces', label: 'Misc (-)', description: 'Subtracted from total' },
          ]}
          onLabelSelect={(_, option) => setType(option?.label ?? null)}
          separator
          values={[{ value: '0.00', placeholder: true, editable: true, numeric: true, inputPlaceholder: '0.00' }]}
        />
        <MixedReadWriteDataRow
          rowId="grand"
          label="Grand Total:"
          values={[{ value: '$4,671.62', numeric: true, emphasis: true }]}
        />
      </div>
    );
  },
};
