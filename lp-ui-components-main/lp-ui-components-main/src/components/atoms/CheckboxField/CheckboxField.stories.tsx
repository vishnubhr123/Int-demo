import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { CheckboxField } from './CheckboxField';

const meta: Meta<typeof CheckboxField> = {
  title: 'Atoms/CheckboxField/React',
  component: CheckboxField,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component: `
## CheckboxField

An independent binary or tri-state selection control.

### React
\`\`\`tsx
import { CheckboxField } from '@procurementpartners/lp-ui-components';

<CheckboxField label="Accept terms" checked={accepted} onChange={setAccepted} />
<CheckboxField label="Select all" indeterminate={partial} checked={all} onChange={toggleAll} />
<CheckboxField label="Email digest" explainer="Sent every Monday at 9 AM" />
\`\`\`

### Web Component
\`\`\`html
<lp-checkbox-field label="Accept terms" checked></lp-checkbox-field>
<lp-checkbox-field label="Select all" indeterminate></lp-checkbox-field>
\`\`\`

### Design Tokens
| Token | Value | Usage |
|-------|-------|-------|
| sizing.checkboxIndicator | 16px | Indicator width & height |
| radius.checkbox | 4px | Indicator border-radius (NOT 6px) |
| color.control.selected | #23890b | Checked/indeterminate fill |
| color.control.selectedPressedRing | #bee8b4 | Focus ring |
| color.control.offBorder | #9fa6bc | Unchecked border |

### Keyboard
- **Space** – Toggle the checkbox
- **Tab** – Move focus between checkboxes
        `,
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    disabled: { control: 'boolean' },
    indeterminate: { control: 'boolean' },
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
type Story = StoryObj<typeof CheckboxField>;

/**
 * Default controlled checkbox
 */
export const Default: Story = {
  render: () => {
    const Demo = () => {
      const [checked, setChecked] = useState(false);
      return <CheckboxField label="Accept terms and conditions" checked={checked} onChange={setChecked} />;
    };
    return <Demo />;
  },
};

/**
 * Checked state
 */
export const Checked: Story = {
  render: () => {
    const Demo = () => {
      const [checked, setChecked] = useState(true);
      return <CheckboxField label="Email notifications enabled" checked={checked} onChange={setChecked} />;
    };
    return <Demo />;
  },
};

/**
 * Indeterminate (mixed) state — for parent/select-all checkboxes
 */
export const Indeterminate: Story = {
  render: () => {
    const Demo = () => {
      const [items, setItems] = useState([true, false, true]);
      const allChecked = items.every(Boolean);
      const someChecked = items.some(Boolean) && !allChecked;

      const toggleAll = () => {
        setItems(allChecked || someChecked ? [false, false, false] : [true, true, true]);
      };
      const toggleItem = (i: number) => {
        const next = [...items];
        next[i] = !next[i];
        setItems(next);
      };

      return (
        <div style={{ display: 'grid', gap: '8px' }}>
          <CheckboxField label="Select all" checked={allChecked} indeterminate={someChecked} onChange={toggleAll} />
          <div style={{ paddingLeft: '26px', display: 'grid', gap: '6px' }}>
            <CheckboxField label="Item A" checked={items[0]} onChange={() => toggleItem(0)} />
            <CheckboxField label="Item B" checked={items[1]} onChange={() => toggleItem(1)} />
            <CheckboxField label="Item C" checked={items[2]} onChange={() => toggleItem(2)} />
          </div>
        </div>
      );
    };
    return <Demo />;
  },
};

/**
 * With explainer text
 */
export const WithExplainer: Story = {
  name: 'With Explainer',
  render: () => {
    const Demo = () => {
      const [checked, setChecked] = useState(true);
      return (
        <CheckboxField
          label="Weekly email digest"
          explainer="Receive a summary of activity every Monday at 9 AM"
          checked={checked}
          onChange={setChecked}
        />
      );
    };
    return <Demo />;
  },
};

/**
 * Disabled states (checked, unchecked, indeterminate)
 */
export const Disabled: Story = {
  render: () => (
    <div style={{ display: 'grid', gap: '8px' }}>
      <CheckboxField label="Disabled unchecked" disabled />
      <CheckboxField label="Disabled checked" disabled checked />
      <CheckboxField label="Disabled indeterminate" disabled checked indeterminate />
    </div>
  ),
};

/**
 * Form settings group
 */
export const SettingsGroup: Story = {
  name: 'Settings Group',
  render: () => {
    const Demo = () => {
      const [email, setEmail] = useState(true);
      const [push, setPush] = useState(false);
      const [sms, setSms] = useState(false);
      return (
        <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
          <legend style={{ fontSize: '14px', fontWeight: 600, color: '#31374a', marginBottom: '12px' }}>
            Notification Preferences
          </legend>
          <div style={{ display: 'grid', gap: '10px' }}>
            <CheckboxField
              label="Email notifications"
              explainer="Daily digest of new invoices"
              checked={email}
              onChange={setEmail}
            />
            <CheckboxField
              label="Push notifications"
              explainer="Real-time alerts on mobile"
              checked={push}
              onChange={setPush}
            />
            <CheckboxField label="SMS notifications" explainer="Critical alerts only" checked={sms} onChange={setSms} />
          </div>
        </fieldset>
      );
    };
    return <Demo />;
  },
};
