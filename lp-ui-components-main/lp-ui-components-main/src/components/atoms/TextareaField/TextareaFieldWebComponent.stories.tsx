import { useEffect, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { registerTextareaFieldElement } from './TextareaFieldWebComponent';

registerTextareaFieldElement();

function WebComponentDemo() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    containerRef.current.innerHTML = '';

    const wrapper = document.createElement('div');
    wrapper.style.display = 'flex';
    wrapper.style.flexDirection = 'column';
    wrapper.style.gap = '24px';
    wrapper.style.maxWidth = '400px';

    // Default
    const textarea1 = document.createElement('lp-textarea-field');
    textarea1.setAttribute('label', 'Notes');
    textarea1.setAttribute('placeholder', 'Add notes...');
    textarea1.setAttribute('rows', '4');
    wrapper.appendChild(textarea1);

    // With helper text
    const textarea2 = document.createElement('lp-textarea-field');
    textarea2.setAttribute('label', 'Description');
    textarea2.setAttribute('placeholder', 'Describe the issue...');
    textarea2.setAttribute('helper-text', 'Max 500 characters');
    textarea2.setAttribute('rows', '3');
    wrapper.appendChild(textarea2);

    // Error state
    const textarea3 = document.createElement('lp-textarea-field');
    textarea3.setAttribute('label', 'Comments');
    textarea3.setAttribute('state', 'error');
    textarea3.setAttribute('error-text', 'Comments are required');
    textarea3.setAttribute('rows', '3');
    wrapper.appendChild(textarea3);

    // Disabled
    const textarea4 = document.createElement('lp-textarea-field');
    textarea4.setAttribute('label', 'Read Only Notes');
    textarea4.setAttribute('value', 'This field is disabled');
    textarea4.setAttribute('disabled', 'true');
    textarea4.setAttribute('rows', '2');
    wrapper.appendChild(textarea4);

    containerRef.current.appendChild(wrapper);
  }, []);

  return (
    <div style={{ padding: '20px' }}>
      <h3 style={{ fontFamily: 'sans-serif', marginBottom: '12px' }}>{'<lp-textarea-field>'} Web Component</h3>
      <p style={{ fontFamily: 'sans-serif', fontSize: '13px', color: '#525b75', marginBottom: '16px' }}>
        Multi-line text input rendered as a Custom Element.
      </p>
      <div ref={containerRef} />
    </div>
  );
}

const meta: Meta = {
  title: 'Atoms/TextareaField/Web Component',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: `
## Web Component Usage

The TextareaField is available as \`<lp-textarea-field>\`.

### Plain HTML
\`\`\`html
<script src="path/to/lp-ui-common.js"></script>
<lp-textarea-field label="Notes" placeholder="Add notes..." rows="4"></lp-textarea-field>
<lp-textarea-field label="Description" helper-text="Max 500 chars" rows="3"></lp-textarea-field>
<lp-textarea-field label="Comments" state="error" error-text="Required"></lp-textarea-field>
\`\`\`

### Attributes
| Attribute | Values |
|-----------|--------|
| \`label\` | Field label text |
| \`value\` | Current value |
| \`placeholder\` | Placeholder text |
| \`rows\` | Number of visible rows |
| \`state\` | \`default\`, \`error\`, \`disabled\` |
| \`helper-text\` | Help text below field |
| \`error-text\` | Error message |
| \`disabled\` | \`true\` to disable |
| \`required\` | \`true\` for required indicator |

### Events
| Event | Detail |
|-------|--------|
| \`textarea-change\` | New value string |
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
