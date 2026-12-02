import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { RadioField } from './RadioField';

const meta: Meta<typeof RadioField> = {
  title: 'Atoms/RadioField/React',
  component: RadioField,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component: `
## RadioField

One option in a mutually exclusive choice set.

### React
\`\`\`tsx
import { RadioField } from '@procurementpartners/lp-ui-components';

<RadioField name="plan" value="basic" label="Basic" checked={plan === 'basic'} onChange={setPlan} />
<RadioField name="plan" value="pro" label="Pro" checked={plan === 'pro'} onChange={setPlan} />
<RadioField name="plan" value="enterprise" label="Enterprise" explainer="Includes SSO and audit logs" checked={plan === 'enterprise'} onChange={setPlan} />
\`\`\`

### Web Component
\`\`\`html
<lp-radio-field name="plan" value="basic" label="Basic" checked></lp-radio-field>
<lp-radio-field name="plan" value="pro" label="Pro"></lp-radio-field>
\`\`\`

### Keyboard
- **Arrow Up/Down** – Move selection within a radio group
- **Space** – Select the focused radio
- **Tab** – Enter/exit the radio group
        `,
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    disabled: { control: 'boolean' },
    error: { control: 'boolean' },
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
type Story = StoryObj<typeof RadioField>;

/**
 * Default radio group with controlled state
 */
export const Default: Story = {
  render: () => {
    const Demo = () => {
      const [value, setValue] = useState('standard');
      return (
        <div style={{ display: 'grid', gap: '8px' }}>
          <RadioField
            name="density"
            value="comfortable"
            label="Comfortable"
            checked={value === 'comfortable'}
            onChange={setValue}
          />
          <RadioField
            name="density"
            value="standard"
            label="Standard"
            checked={value === 'standard'}
            onChange={setValue}
          />
          <RadioField
            name="density"
            value="compact"
            label="Compact"
            checked={value === 'compact'}
            onChange={setValue}
          />
        </div>
      );
    };
    return <Demo />;
  },
};

/**
 * With explainer text for context
 */
export const WithExplainer: Story = {
  name: 'With Explainer',
  render: () => {
    const Demo = () => {
      const [value, setValue] = useState('offset');
      return (
        <div style={{ display: 'grid', gap: '12px' }}>
          <RadioField
            name="pagination"
            value="offset"
            label="Offset pagination"
            explainer="Best for smaller datasets with random access"
            checked={value === 'offset'}
            onChange={setValue}
          />
          <RadioField
            name="pagination"
            value="cursor"
            label="Cursor pagination"
            explainer="Best for large datasets with sequential access"
            checked={value === 'cursor'}
            onChange={setValue}
          />
          <RadioField
            name="pagination"
            value="none"
            label="No pagination"
            explainer="Load all data at once (client-side only)"
            checked={value === 'none'}
            onChange={setValue}
          />
        </div>
      );
    };
    return <Demo />;
  },
};

/**
 * Disabled state (both checked and unchecked)
 */
export const Disabled: Story = {
  render: () => (
    <div style={{ display: 'grid', gap: '8px' }}>
      <RadioField name="disabled-demo" value="a" label="Disabled unchecked" disabled />
      <RadioField name="disabled-demo" value="b" label="Disabled checked" disabled checked />
      <RadioField name="disabled-demo" value="c" label="Enabled option" />
    </div>
  ),
};

/**
 * Error state
 */
export const Error: Story = {
  render: () => (
    <div style={{ display: 'grid', gap: '8px' }}>
      <RadioField name="error-demo" value="a" label="Option A" error />
      <RadioField name="error-demo" value="b" label="Option B" error checked />
      <RadioField name="error-demo" value="c" label="Option C" error />
    </div>
  ),
};

/**
 * Practical use case — payment method selection
 */
export const UseCase: Story = {
  name: 'Use Case — Payment Method',
  render: () => {
    const Demo = () => {
      const [method, setMethod] = useState('card');
      return (
        <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
          <legend style={{ fontSize: '14px', fontWeight: 600, color: '#31374a', marginBottom: '12px' }}>
            Payment Method
          </legend>
          <div style={{ display: 'grid', gap: '10px' }}>
            <RadioField
              name="payment"
              value="card"
              label="Credit Card"
              explainer="Visa, Mastercard, Amex"
              checked={method === 'card'}
              onChange={setMethod}
            />
            <RadioField
              name="payment"
              value="bank"
              label="Bank Transfer"
              explainer="Direct deposit, 2-3 business days"
              checked={method === 'bank'}
              onChange={setMethod}
            />
            <RadioField
              name="payment"
              value="check"
              label="Check"
              explainer="Mailed to vendor address on file"
              checked={method === 'check'}
              onChange={setMethod}
            />
          </div>
        </fieldset>
      );
    };
    return <Demo />;
  },
};
