import { useEffect, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { registerSingleSelectElement, LPSingleSelectElement } from './SingleSelectWebComponent';

registerSingleSelectElement();

function WebComponentDemo() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    containerRef.current.innerHTML = '';

    const wrapper = document.createElement('div');
    wrapper.style.display = 'grid';
    wrapper.style.gap = '20px';
    wrapper.style.maxWidth = '280px';
    wrapper.style.minHeight = '360px';

    // Basic select
    const deptSelect = document.createElement('lp-single-select') as LPSingleSelectElement;
    deptSelect.setAttribute('label', 'Department');
    deptSelect.setAttribute('placeholder', 'Select department');
    deptSelect.options = [
      { value: 'eng', label: 'Engineering' },
      { value: 'sales', label: 'Sales' },
      { value: 'marketing', label: 'Marketing' },
      { value: 'finance', label: 'Finance' },
    ];
    deptSelect.addEventListener('value-change', (e) => {
      console.log('Department changed:', (e as CustomEvent).detail.value);
    });
    wrapper.appendChild(deptSelect);

    // Pre-selected
    const periodSelect = document.createElement('lp-single-select') as LPSingleSelectElement;
    periodSelect.setAttribute('label', 'Fiscal Period');
    periodSelect.options = [
      { value: 'q1', label: 'Q1 2026' },
      { value: 'q2', label: 'Q2 2026' },
      { value: 'q3', label: 'Q3 2026' },
    ];
    periodSelect.value = 'q2';
    periodSelect.setAttribute('value', 'q2');
    wrapper.appendChild(periodSelect);

    // Error state
    const errorSelect = document.createElement('lp-single-select') as LPSingleSelectElement;
    errorSelect.setAttribute('label', 'Category');
    errorSelect.setAttribute('error-text', 'Please select a category');
    errorSelect.setAttribute('required', 'true');
    errorSelect.options = [
      { value: 'a', label: 'Category A' },
      { value: 'b', label: 'Category B' },
    ];
    wrapper.appendChild(errorSelect);

    containerRef.current.appendChild(wrapper);
  }, []);

  return (
    <div style={{ padding: '20px' }}>
      <h3 style={{ fontFamily: 'sans-serif', marginBottom: '12px' }}>{'<lp-single-select>'} Web Component</h3>
      <p style={{ fontFamily: 'sans-serif', fontSize: '13px', color: '#525b75', marginBottom: '16px' }}>
        Select dropdowns rendered as Custom Elements. Set options via JS property.
      </p>
      <div ref={containerRef} />
    </div>
  );
}

const meta: Meta = {
  title: 'Atoms/SingleSelect/Web Component',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: `
## Web Component Usage

The SingleSelect is available as \`<lp-single-select>\`.

### Plain HTML
\`\`\`html
<lp-single-select label="Department" placeholder="Select"></lp-single-select>
<script>
  const select = document.querySelector('lp-single-select');
  select.options = [
    { value: 'eng', label: 'Engineering' },
    { value: 'sales', label: 'Sales' },
  ];
  select.addEventListener('value-change', (e) => {
    console.log('Selected:', e.detail.value);
  });
</script>
\`\`\`

### Register
\`\`\`ts
import { registerSingleSelectElement } from 'lp-ui-components';
registerSingleSelectElement();
\`\`\`

### Attributes
| Attribute | Type | Description |
|-----------|------|-------------|
| \`label\` | string | Visible label |
| \`value\` | string | Selected value |
| \`placeholder\` | string | Placeholder when empty |
| \`disabled\` | true/false | Disable control |
| \`required\` | true/false | Mark as required |
| \`error-text\` | string | Error message |
| \`helper-text\` | string | Helper text |

### Properties (JS)
| Property | Type | Description |
|----------|------|-------------|
| \`options\` | \`SelectOption[]\` | Array of { value, label, disabled? } |
| \`value\` | string | Get/set selected value |

### Events
| Event | Detail | Description |
|-------|--------|-------------|
| \`value-change\` | \`{ value }\` | Fired when selection changes |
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
