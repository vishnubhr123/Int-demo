import { useEffect, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import {
  registerSplitActionButtonElement,
  LPSplitActionButtonElement,
} from './SplitActionButtonWebComponent';
import { registerButtonElement, LPButtonElement } from '../Button/ButtonWebComponent';
import type { SplitActionEntry } from './types';

registerSplitActionButtonElement();
registerButtonElement();

const INVOICE_ACTIONS: SplitActionEntry[] = [
  { id: 'next', label: 'Submit and next invoice (default)' },
  { id: 'list', label: 'Submit and return to list' },
  { id: 'review', label: 'Submit and go to invoice (this review only)' },
  { type: 'separator' },
  { id: 'attention', label: 'Send to Needs Attention' },
  { id: 'dismiss', label: 'Dismiss' },
];

function WebComponentDemo() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;
    host.innerHTML = '';

    const row = document.createElement('div');
    row.style.display = 'flex';
    row.style.gap = '12px';
    row.style.alignItems = 'center';

    // Save Changes as a sibling Web Component button.
    const save = document.createElement('lp-button') as LPButtonElement;
    save.setAttribute('variant', 'secondary');
    save.textContent = 'Save Changes';
    save.addEventListener('button-click', () => console.log('Save Changes clicked'));
    row.appendChild(save);

    const el = document.createElement('lp-split-action-button') as LPSplitActionButtonElement;
    el.setAttribute('variant', 'primary');
    el.setAttribute('primary-label', 'Submit and next invoice');
    // Menu items via the JS property (preferred over the JSON attribute).
    el.menuItems = INVOICE_ACTIONS;
    el.addEventListener('primary-click', () => console.log('Primary: Submit and next invoice'));
    el.addEventListener('menu-select', (e) => {
      const { itemId } = (e as CustomEvent<{ itemId: string }>).detail;
      console.log('Menu select:', itemId);
    });
    row.appendChild(el);

    host.appendChild(row);
  }, []);

  return (
    <div style={{ padding: 20 }}>
      <h3 style={{ fontFamily: 'sans-serif', marginBottom: 12 }}>{'<lp-split-action-button>'} Web Component</h3>
      <p style={{ fontFamily: 'sans-serif', fontSize: 13, color: '#525b75', marginBottom: 16, maxWidth: 420 }}>
        Rendered as a Custom Element in a shadow root. Scalar props map to attributes; menu items are
        set via the <code>menuItems</code> property. Events bubble and are composed.
      </p>
      <div ref={containerRef} />
    </div>
  );
}

const meta: Meta = {
  title: 'Atoms/Split Action/Web Component',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: `
## Web Component Usage

The SplitActionButton is available as \`<lp-split-action-button>\`.

### Plain HTML
\`\`\`html
<script src="path/to/lp-ui-common.js"></script>
<lp-split-action-button
  variant="primary"
  primary-label="Submit and next invoice"
  menu-items='[{"id":"next","label":"Submit and next invoice (default)"},{"id":"list","label":"Submit and return to list"}]'
></lp-split-action-button>
\`\`\`

### Register
\`\`\`ts
import { registerSplitActionButtonElement } from 'lp-ui-components';
registerSplitActionButtonElement();
\`\`\`

### Attributes
| Attribute | Values | Description |
|-----------|--------|-------------|
| \`variant\` | primary, secondary, text, danger, link-button, ghost | Visual style |
| \`primary-label\` | string | Primary segment label |
| \`primary-icon\` | string | Font Awesome class for the primary segment |
| \`menu-align\` | bottom-start, bottom-end, top-start, top-end | Menu alignment |
| \`menu-aria-label\` | string | Accessible label for the chevron/menu |
| \`menu-items\` | JSON array | Menu items (or set the \`menuItems\` property) |
| \`size\` | sm, md, lg | Control height |
| \`disabled\` | true/false | Disable both segments |
| \`loading\` | true/false | Loading state |

A malformed \`menu-items\` JSON attribute throws a descriptive error (fail loud).

### Events
| Event | Detail | Description |
|-------|--------|-------------|
| \`primary-click\` | — | Primary segment clicked |
| \`menu-select\` | \`{ itemId: string }\` | A menu item was selected |
        `,
      },
    },
  },
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;

export const SplitAction: Story = {
  name: 'Split Action',
  render: () => <WebComponentDemo />,
};
