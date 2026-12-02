import React, { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { DateRangePicker } from './DateRangePicker';

const meta: Meta<typeof DateRangePicker> = {
  title: 'Molecules/DateRangePicker/React',
  component: DateRangePicker,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A two-field date range picker using native `<input type="date">`. ' +
          'Cross-bounding prevents selecting an invalid (reversed) range. ' +
          'Supports default, error, and disabled states.',
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof DateRangePicker>;

function ControlledPicker(props: Partial<React.ComponentProps<typeof DateRangePicker>>) {
  const [from, setFrom] = useState(props.fromValue ?? '');
  const [to, setTo] = useState(props.toValue ?? '');
  return (
    <DateRangePicker
      label="Date range"
      fromValue={from}
      toValue={to}
      onFromChange={setFrom}
      onToChange={setTo}
      {...props}
    />
  );
}

export const Default: Story = {
  render: () => <ControlledPicker />,
};

export const WithValues: Story = {
  render: () => <ControlledPicker fromValue="2026-01-01" toValue="2026-06-30" />,
};

export const WithMinMax: Story = {
  render: () => <ControlledPicker minDate="2026-01-01" maxDate="2026-12-31" />,
};

export const ErrorState: Story = {
  render: () => (
    <ControlledPicker
      state="error"
      helperText="End date must be after start date."
      fromValue="2026-06-15"
      toValue="2026-06-01"
    />
  ),
};

export const Disabled: Story = {
  render: () => <ControlledPicker disabled fromValue="2026-03-01" toValue="2026-03-31" />,
};

export const WithHelperText: Story = {
  render: () => <ControlledPicker helperText="Select a date range to filter results." />,
};

export const CustomLabels: Story = {
  render: () => <ControlledPicker fromLabel="Start date" toLabel="End date" />,
};

export const SmallSize: Story = {
  render: () => <ControlledPicker size="sm" />,
};

export const LargeSize: Story = {
  render: () => <ControlledPicker size="lg" />,
};
