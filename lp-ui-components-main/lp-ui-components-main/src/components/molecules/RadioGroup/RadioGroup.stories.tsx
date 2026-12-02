import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { RadioGroup } from './RadioGroup';

const meta: Meta<typeof RadioGroup> = {
  title: 'Molecules/RadioGroup/React',
  component: RadioGroup,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof RadioGroup>;

const paymentOptions = [
  { value: 'card', label: 'Credit Card' },
  { value: 'bank', label: 'Bank Transfer', explainer: '1-3 business days' },
  { value: 'invoice', label: 'Invoice', explainer: '30-day payment terms' },
];

export const Default: Story = {
  render: () => {
    const Demo = () => {
      const [selected, setSelected] = useState('card');
      return (
        <RadioGroup
          label="Payment Method"
          name="payment"
          options={paymentOptions}
          value={selected}
          onChange={setSelected}
        />
      );
    };
    return <Demo />;
  },
};

export const Horizontal: Story = {
  render: () => {
    const Demo = () => {
      const [selected, setSelected] = useState('standard');
      return (
        <RadioGroup
          label="Density"
          name="density"
          options={[
            { value: 'comfortable', label: 'Comfortable' },
            { value: 'standard', label: 'Standard' },
            { value: 'compact', label: 'Compact' },
          ]}
          value={selected}
          onChange={setSelected}
          direction="horizontal"
        />
      );
    };
    return <Demo />;
  },
};

export const WithError: Story = {
  render: () => {
    const Demo = () => {
      const [selected, setSelected] = useState<string | undefined>(undefined);
      return (
        <RadioGroup
          label="Approval Action"
          name="approval"
          options={[
            { value: 'approve', label: 'Approve' },
            { value: 'reject', label: 'Reject' },
            { value: 'escalate', label: 'Escalate' },
          ]}
          value={selected}
          onChange={setSelected}
          errorText="Please select an action."
        />
      );
    };
    return <Demo />;
  },
};

export const Disabled: Story = {
  args: {
    label: 'Subscription (locked)',
    name: 'plan',
    options: [
      { value: 'free', label: 'Free' },
      { value: 'pro', label: 'Professional' },
      { value: 'enterprise', label: 'Enterprise' },
    ],
    value: 'pro',
    disabled: true,
  },
};

export const PartiallyDisabled: Story = {
  render: () => {
    const Demo = () => {
      const [selected, setSelected] = useState('email');
      return (
        <RadioGroup
          label="Delivery Method"
          name="delivery"
          options={[
            { value: 'email', label: 'Email' },
            { value: 'fax', label: 'Fax', disabled: true, explainer: 'No longer supported' },
            { value: 'portal', label: 'Vendor Portal' },
          ]}
          value={selected}
          onChange={setSelected}
        />
      );
    };
    return <Demo />;
  },
};
