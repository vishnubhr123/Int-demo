import { useEffect, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { registerInputFieldElement, LPInputFieldElement } from './InputFieldWebComponent';

registerInputFieldElement();

function WebComponentDemo() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    containerRef.current.innerHTML = '';

    const wrapper = document.createElement('div');
    wrapper.style.display = 'grid';
    wrapper.style.gap = '20px';
    wrapper.style.maxWidth = '320px';

    // Basic text input
    const nameField = document.createElement('lp-input-field') as LPInputFieldElement;
    nameField.setAttribute('label', 'Full Name');
    nameField.setAttribute('placeholder', 'Enter your name');
    nameField.addEventListener('input-change', (e) => {
      console.log('Name changed:', (e as CustomEvent).detail.value);
    });
    wrapper.appendChild(nameField);

    // Numeric with prefix
    const amountField = document.createElement('lp-input-field') as LPInputFieldElement;
    amountField.setAttribute('label', 'Amount');
    amountField.setAttribute('prefix', '$');
    amountField.setAttribute('numeric', 'true');
    amountField.setAttribute('placeholder', '0.00');
    amountField.setAttribute('input-mode', 'decimal');
    wrapper.appendChild(amountField);

    // With suffix
    const weightField = document.createElement('lp-input-field') as LPInputFieldElement;
    weightField.setAttribute('label', 'Weight');
    weightField.setAttribute('suffix', 'kg');
    weightField.setAttribute('numeric', 'true');
    weightField.setAttribute('placeholder', '0');
    wrapper.appendChild(weightField);

    // Error state
    const errorField = document.createElement('lp-input-field') as LPInputFieldElement;
    errorField.setAttribute('label', 'Email');
    errorField.setAttribute('value', 'invalid-email');
    errorField.setAttribute('error-text', 'Please enter a valid email address');
    wrapper.appendChild(errorField);

    // Disabled
    const disabledField = document.createElement('lp-input-field') as LPInputFieldElement;
    disabledField.setAttribute('label', 'Read Only');
    disabledField.setAttribute('value', 'Cannot edit this');
    disabledField.setAttribute('disabled', 'true');
    wrapper.appendChild(disabledField);

    containerRef.current.appendChild(wrapper);
  }, []);

  return (
    <div style={{ padding: '20px' }}>
      <h3 style={{ fontFamily: 'sans-serif', marginBottom: '12px' }}>{'<lp-input-field>'} Web Component</h3>
      <p style={{ fontFamily: 'sans-serif', fontSize: '13px', color: '#525b75', marginBottom: '16px' }}>
        Input fields rendered as Custom Elements. Can be used in any framework or plain HTML.
      </p>
      <div ref={containerRef} />
    </div>
  );
}

const meta: Meta = {
  title: 'Atoms/InputField/Web Component',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: `
## Web Component Usage

The InputField is available as \`<lp-input-field>\`.

### Plain HTML
\`\`\`html
<lp-input-field label="Email" placeholder="you@company.com" type="email"></lp-input-field>
<lp-input-field label="Amount" prefix="$" numeric="true" placeholder="0.00"></lp-input-field>
<lp-input-field label="Weight" suffix="kg" numeric="true"></lp-input-field>
\`\`\`

### Register
\`\`\`ts
import { registerInputFieldElement } from 'lp-ui-components';
registerInputFieldElement();
\`\`\`

### Attributes
| Attribute | Type | Description |
|-----------|------|-------------|
| \`label\` | string | Visible label |
| \`value\` | string | Field value |
| \`placeholder\` | string | Placeholder text |
| \`type\` | string | Input type (text, email, password, etc.) |
| \`input-mode\` | string | Keyboard hint (numeric, decimal) |
| \`numeric\` | true/false | Right-align with tabular-nums |
| \`prefix\` | string | Left indicator (e.g. "$") |
| \`suffix\` | string | Right indicator (e.g. "kg") |
| \`error-text\` | string | Error message (shows error state) |
| \`helper-text\` | string | Helper text below field |
| \`disabled\` | true/false | Disable field |
| \`required\` | true/false | Mark as required |

### Events
| Event | Detail | Description |
|-------|--------|-------------|
| \`input-change\` | \`{ value }\` | Fired on value change |
        `,
      },
    },
  },
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => <WebComponentDemo />,
};
