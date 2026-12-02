import { useEffect, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { registerCheckboxFieldElement, LPCheckboxFieldElement } from './CheckboxFieldWebComponent';

registerCheckboxFieldElement();

function WebComponentDemo() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    containerRef.current.innerHTML = '';

    const wrapper = document.createElement('div');
    wrapper.style.display = 'grid';
    wrapper.style.gap = '8px';

    const options = [
      { label: 'Email notifications', checked: true },
      { label: 'Push notifications', checked: false },
      { label: 'SMS notifications', checked: false },
    ];

    options.forEach((opt) => {
      const cb = document.createElement('lp-checkbox-field') as LPCheckboxFieldElement;
      cb.setAttribute('label', opt.label);
      if (opt.checked) cb.setAttribute('checked', '');
      cb.addEventListener('checkbox-change', ((e: CustomEvent) => {
        console.log(`${opt.label}: ${e.detail.checked}`);
      }) as EventListener);
      wrapper.appendChild(cb);
    });

    // Indeterminate example
    const indeterminate = document.createElement('lp-checkbox-field') as LPCheckboxFieldElement;
    indeterminate.setAttribute('label', 'Select all (indeterminate)');
    indeterminate.setAttribute('indeterminate', '');
    wrapper.appendChild(indeterminate);

    containerRef.current.appendChild(wrapper);
  }, []);

  return (
    <div style={{ padding: '20px' }}>
      <h3 style={{ fontFamily: 'sans-serif', marginBottom: '12px' }}>{'<lp-checkbox-field>'} Web Component</h3>
      <p style={{ fontFamily: 'sans-serif', fontSize: '13px', color: '#525b75', marginBottom: '16px' }}>
        Checkboxes rendered as Custom Elements.
      </p>
      <div ref={containerRef} />
    </div>
  );
}

const meta: Meta = {
  title: 'Atoms/CheckboxField/Web Component',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: `
## Web Component Usage

Available as \`<lp-checkbox-field>\`.

### Plain HTML
\`\`\`html
<lp-checkbox-field label="Accept terms" checked></lp-checkbox-field>
<lp-checkbox-field label="Select all" indeterminate></lp-checkbox-field>
<lp-checkbox-field label="Disabled" disabled></lp-checkbox-field>
\`\`\`

### Register
\`\`\`ts
import { registerCheckboxFieldElement } from '@procurementpartners/lp-ui-components';
registerCheckboxFieldElement();
\`\`\`

### Attributes
| Attribute | Values | Description |
|-----------|--------|-------------|
| \`label\` | string | Visible label text |
| \`checked\` | present/absent | Checked state |
| \`indeterminate\` | present/absent | Mixed state |
| \`disabled\` | present/absent | Disable checkbox |
| \`name\` | string | Form submission name |
| \`value\` | string | Form submission value |
| \`explainer\` | string | Helper text below label |

### Events
| Event | Detail | Description |
|-------|--------|-------------|
| \`checkbox-change\` | \`{ checked: boolean }\` | Fired when toggled |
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
