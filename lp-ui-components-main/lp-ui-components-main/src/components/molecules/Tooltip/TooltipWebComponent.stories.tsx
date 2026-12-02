import { useEffect, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { registerTooltipElement } from './TooltipWebComponent';

registerTooltipElement();

function WebComponentDemo() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    containerRef.current.innerHTML = '';

    const wrapper = document.createElement('div');
    wrapper.style.display = 'flex';
    wrapper.style.gap = '12px';

    const tooltips = [
      { content: 'Refresh data', text: '↻' },
      { content: 'Export CSV', text: '↓' },
      { content: 'Column settings', text: '⫶' },
    ];

    tooltips.forEach(({ content, text }) => {
      const el = document.createElement('lp-tooltip');
      el.setAttribute('content', content);
      el.setAttribute('trigger-text', text);
      wrapper.appendChild(el);
    });

    containerRef.current.appendChild(wrapper);
  }, []);

  return (
    <div style={{ padding: '20px' }}>
      <h3 style={{ fontFamily: 'sans-serif', marginBottom: '12px' }}>{'<lp-tooltip>'} Web Component</h3>
      <p style={{ fontFamily: 'sans-serif', fontSize: '13px', color: '#525b75', marginBottom: '16px' }}>
        Tooltips rendered as Custom Elements.
      </p>
      <div ref={containerRef} />
    </div>
  );
}

const meta: Meta = {
  title: 'Molecules/Tooltip/Web Component',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: `
## Web Component Usage

Available as \`<lp-tooltip>\`.

### Plain HTML
\`\`\`html
<lp-tooltip content="Refresh the table" trigger-text="↻"></lp-tooltip>
\`\`\`

### Register
\`\`\`ts
import { registerTooltipElement } from '@procurementpartners/lp-ui-components';
registerTooltipElement();
\`\`\`

### Attributes
| Attribute | Values | Description |
|-----------|--------|-------------|
| \`content\` | string | Tooltip text |
| \`placement\` | top/right/bottom/left | Position |
| \`show-delay\` | number | Hover delay (ms) |
| \`hide-delay\` | number | Hide delay (ms) |
| \`disabled\` | present/absent | Prevent showing |
| \`trigger-text\` | string | Text content of the trigger |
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
