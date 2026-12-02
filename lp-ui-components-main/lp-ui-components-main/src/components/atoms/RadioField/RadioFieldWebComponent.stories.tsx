import { useEffect, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { registerRadioFieldElement, LPRadioFieldElement } from './RadioFieldWebComponent';

registerRadioFieldElement();

function createRadioElement(wrapper: HTMLElement, opt: { value: string; label: string }, checked: boolean): void {
  const radio = document.createElement('lp-radio-field') as LPRadioFieldElement;
  radio.setAttribute('name', 'wc-size');
  radio.setAttribute('value', opt.value);
  radio.setAttribute('label', opt.label);
  if (checked) radio.setAttribute('checked', '');
  radio.addEventListener('radio-change', ((e: CustomEvent) => {
    // Uncheck siblings
    wrapper.querySelectorAll('lp-radio-field').forEach((el) => el.removeAttribute('checked'));
    (e.target as HTMLElement).setAttribute('checked', '');
  }) as EventListener);
  wrapper.appendChild(radio);
}

function WebComponentDemo() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    containerRef.current.innerHTML = '';

    const wrapper = document.createElement('div');
    wrapper.style.display = 'grid';
    wrapper.style.gap = '8px';

    const options = [
      { value: 'sm', label: 'Small' },
      { value: 'md', label: 'Medium' },
      { value: 'lg', label: 'Large' },
    ];

    options.forEach((opt, i) => {
      createRadioElement(wrapper, opt, i === 1);
    });

    containerRef.current.appendChild(wrapper);
  }, []);

  return (
    <div style={{ padding: '20px' }}>
      <h3 style={{ fontFamily: 'sans-serif', marginBottom: '12px' }}>{'<lp-radio-field>'} Web Component</h3>
      <p style={{ fontFamily: 'sans-serif', fontSize: '13px', color: '#525b75', marginBottom: '16px' }}>
        Radio fields rendered as Custom Elements.
      </p>
      <div ref={containerRef} />
    </div>
  );
}

const meta: Meta = {
  title: 'Atoms/RadioField/Web Component',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: `
## Web Component Usage

Available as \`<lp-radio-field>\`.

### Plain HTML
\`\`\`html
<lp-radio-field name="plan" value="basic" label="Basic" checked></lp-radio-field>
<lp-radio-field name="plan" value="pro" label="Pro"></lp-radio-field>
<lp-radio-field name="plan" value="enterprise" label="Enterprise" explainer="SSO included"></lp-radio-field>
\`\`\`

### Register
\`\`\`ts
import { registerRadioFieldElement } from '@procurementpartners/lp-ui-components';
registerRadioFieldElement();
\`\`\`

### Attributes
| Attribute | Values | Description |
|-----------|--------|-------------|
| \`name\` | string | Shared group name (required) |
| \`value\` | string | Value submitted when selected |
| \`label\` | string | Visible label text |
| \`checked\` | present/absent | Selected state |
| \`disabled\` | present/absent | Disable radio |
| \`error\` | present/absent | Error state |
| \`explainer\` | string | Helper text below label |

### Events
| Event | Detail | Description |
|-------|--------|-------------|
| \`radio-change\` | \`{ value: string }\` | Fired when radio is selected |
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
