import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { InputField } from './InputField';

const meta: Meta<typeof InputField> = {
  title: 'Atoms/InputField/React',
  component: InputField,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component: `
## InputField

A single-line text/numeric input with label, validation states, and optional prefix/suffix indicators.

### React
\`\`\`tsx
import { InputField } from 'lp-ui-components';

<InputField label="Email" placeholder="you@company.com" type="email" />
<InputField label="Amount" prefix="$" numeric placeholder="0.00" />
<InputField label="Weight" suffix="kg" numeric />
\`\`\`

### Web Component
\`\`\`html
<lp-input-field label="Email" placeholder="you@company.com" type="email"></lp-input-field>
<lp-input-field label="Amount" prefix="$" numeric="true" placeholder="0.00"></lp-input-field>
\`\`\`

### Validation States
\`\`\`tsx
<InputField label="Name" errorText="Name is required" />
<InputField label="Code" successText="Valid code" value="ABC-123" />
<InputField label="Qty" cautionText="Low stock" value="2" numeric />
\`\`\`
        `,
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    state: { control: 'select', options: ['default', 'error', 'success', 'caution', 'disabled'] },
    type: { control: 'select', options: ['text', 'email', 'password', 'tel', 'url', 'search'] },
    numeric: { control: 'boolean' },
    disabled: { control: 'boolean' },
    readOnly: { control: 'boolean' },
    required: { control: 'boolean' },
  },
  decorators: [
    (Story) => (
      <div style={{ width: '320px' }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof InputField>;

/**
 * Default text input with placeholder
 */
export const Default: Story = {
  args: {
    label: 'Full Name',
    placeholder: 'Enter your name',
  },
};

/**
 * Controlled input with onChange
 */
export const Controlled: Story = {
  render: () => {
    const ControlledStory = () => {
      const [value, setValue] = useState('');
      return (
        <div style={{ display: 'grid', gap: '12px' }}>
          <InputField label="Username" value={value} placeholder="Enter username" onChange={setValue} />
          <p style={{ margin: 0, fontSize: '12px', color: '#525b75' }}>Value: "{value}"</p>
        </div>
      );
    };
    return <ControlledStory />;
  },
};

/**
 * Numeric input with prefix and suffix
 */
export const Numeric: Story = {
  render: () => (
    <div style={{ display: 'grid', gap: '16px' }}>
      <InputField label="Amount" prefix="$" numeric placeholder="0.00" inputMode="decimal" />
      <InputField label="Weight" suffix="kg" numeric placeholder="0" inputMode="numeric" />
      <InputField label="Discount" suffix="%" numeric placeholder="0" inputMode="numeric" />
    </div>
  ),
};

/**
 * All validation states
 */
export const ValidationStates: Story = {
  name: 'Validation States',
  render: () => (
    <div style={{ display: 'grid', gap: '20px' }}>
      <InputField label="Default" placeholder="No validation" />
      <InputField label="With Helper" placeholder="Enter value" helperText="This field is optional" />
      <InputField label="Error" value="bad-email" errorText="Please enter a valid email address" />
      <InputField label="Success" value="ABC-123" successText="Valid code" />
      <InputField label="Caution" value="2" numeric cautionText="Low stock — consider reordering" />
      <InputField label="Disabled" value="Cannot edit" disabled />
      <InputField label="Read Only" value="View only" readOnly />
    </div>
  ),
};

/**
 * Required field
 */
export const Required: Story = {
  args: {
    label: 'Email Address',
    placeholder: 'you@company.com',
    type: 'email',
    required: true,
  },
};

/**
 * With prefix and suffix
 */
export const PrefixSuffix: Story = {
  name: 'Prefix & Suffix',
  render: () => (
    <div style={{ display: 'grid', gap: '16px' }}>
      <InputField label="Website" prefix="https://" placeholder="example.com" />
      <InputField label="Price" prefix="$" suffix="USD" numeric placeholder="0.00" />
      <InputField label="Temperature" suffix="°C" numeric placeholder="0" />
    </div>
  ),
};
