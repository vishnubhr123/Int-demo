import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { SwitchField } from './SwitchField';

const meta: Meta<typeof SwitchField> = {
  title: 'Atoms/SwitchField/React',
  component: SwitchField,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component: `
## SwitchField

A toggle switch for settings and modes with immediate effect.

### React
\`\`\`tsx
import { SwitchField } from 'lp-ui-components';

<SwitchField label="Email notifications" checked={on} onChange={setOn} />
<SwitchField label="Dark mode" explainer="Applies to all pages" />
\`\`\`

### Web Component
\`\`\`html
<lp-switch-field label="Notifications" checked></lp-switch-field>
\`\`\`
        `,
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    disabled: { control: 'boolean' },
  },
  decorators: [
    (Story) => (
      <div style={{ width: '300px' }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof SwitchField>;

export const Default: Story = {
  render: () => {
    const Demo = () => {
      const [checked, setChecked] = useState(false);
      return <SwitchField label="Email notifications" checked={checked} onChange={setChecked} />;
    };
    return <Demo />;
  },
};

export const Checked: Story = {
  render: () => {
    const Demo = () => {
      const [checked, setChecked] = useState(true);
      return <SwitchField label="Auto-save enabled" checked={checked} onChange={setChecked} />;
    };
    return <Demo />;
  },
};

export const WithExplainer: Story = {
  name: 'With Explainer',
  render: () => {
    const Demo = () => {
      const [checked, setChecked] = useState(true);
      return (
        <SwitchField
          label="Dark mode"
          explainer="Applies to all pages and persists across sessions"
          checked={checked}
          onChange={setChecked}
        />
      );
    };
    return <Demo />;
  },
};

export const Disabled: Story = {
  render: () => (
    <div style={{ display: 'grid', gap: '12px' }}>
      <SwitchField label="Disabled off" disabled />
      <SwitchField label="Disabled on" disabled defaultChecked />
    </div>
  ),
};

export const MultipleSettings: Story = {
  name: 'Settings Group',
  render: () => {
    const Demo = () => {
      const [email, setEmail] = useState(true);
      const [push, setPush] = useState(false);
      const [sms, setSms] = useState(false);
      return (
        <div style={{ display: 'grid', gap: '4px' }}>
          <SwitchField label="Email notifications" checked={email} onChange={setEmail} />
          <SwitchField label="Push notifications" checked={push} onChange={setPush} />
          <SwitchField label="SMS notifications" checked={sms} onChange={setSms} explainer="Standard rates may apply" />
        </div>
      );
    };
    return <Demo />;
  },
};
