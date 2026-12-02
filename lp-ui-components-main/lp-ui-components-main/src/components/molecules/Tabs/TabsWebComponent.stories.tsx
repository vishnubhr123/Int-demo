import { useEffect, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { registerTabsElement, LPTabsElement } from './TabsWebComponent';

registerTabsElement();

function WebComponentDemo() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    containerRef.current.innerHTML = '';

    const wrapper = document.createElement('div');
    wrapper.style.display = 'grid';
    wrapper.style.gap = '24px';

    // Standard tabs
    const standardLabel = document.createElement('p');
    standardLabel.style.cssText = 'margin:0;font-size:13px;color:#525b75;font-weight:700;';
    standardLabel.textContent = 'Standard variant:';
    wrapper.appendChild(standardLabel);

    const standardTabs = document.createElement('lp-tabs') as LPTabsElement;
    standardTabs.setAttribute('aria-label', 'Invoice sections');
    standardTabs.setAttribute('active-key', 'invoices');
    standardTabs.items = [
      { key: 'invoices', label: 'Invoices' },
      { key: 'approvals', label: 'Approvals' },
      { key: 'payments', label: 'Payments' },
      { key: 'exceptions', label: 'Exceptions' },
    ];
    standardTabs.addEventListener('tab-change', (e) => {
      console.log('Tab changed:', (e as CustomEvent).detail.key);
      standardTabs.activeKey = (e as CustomEvent).detail.key;
    });
    wrapper.appendChild(standardTabs);

    // Listing tabs
    const listingLabel = document.createElement('p');
    listingLabel.style.cssText = 'margin:16px 0 0;font-size:13px;color:#525b75;font-weight:700;';
    listingLabel.textContent = 'Listing variant:';
    wrapper.appendChild(listingLabel);

    const listingTabs = document.createElement('lp-tabs') as LPTabsElement;
    listingTabs.setAttribute('aria-label', 'Status filter');
    listingTabs.setAttribute('active-key', 'open');
    listingTabs.setAttribute('variant', 'listing');
    listingTabs.items = [
      { key: 'open', label: 'Open' },
      { key: 'matched', label: 'Matched' },
      { key: 'review', label: 'Needs Review' },
      { key: 'paid', label: 'Paid' },
    ];
    listingTabs.addEventListener('tab-change', (e) => {
      listingTabs.activeKey = (e as CustomEvent).detail.key;
    });
    wrapper.appendChild(listingTabs);

    containerRef.current.appendChild(wrapper);
  }, []);

  return (
    <div style={{ padding: '20px' }}>
      <h3 style={{ fontFamily: 'sans-serif', marginBottom: '12px' }}>{'<lp-tabs>'} Web Component</h3>
      <p style={{ fontFamily: 'sans-serif', fontSize: '13px', color: '#525b75', marginBottom: '16px' }}>
        Tab groups rendered as Custom Elements. Set items via JS property.
      </p>
      <div ref={containerRef} />
    </div>
  );
}

const meta: Meta = {
  title: 'Molecules/Tabs/Web Component',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: `
## Web Component Usage

The Tabs component is available as \`<lp-tabs>\`.

### Plain HTML
\`\`\`html
<lp-tabs aria-label="Invoice sections" active-key="invoices"></lp-tabs>
<script>
  const tabs = document.querySelector('lp-tabs');
  tabs.items = [
    { key: 'invoices', label: 'Invoices' },
    { key: 'approvals', label: 'Approvals' },
    { key: 'payments', label: 'Payments' },
  ];
  tabs.addEventListener('tab-change', (e) => {
    tabs.activeKey = e.detail.key;
  });
</script>
\`\`\`

### Register
\`\`\`ts
import { registerTabsElement } from 'lp-ui-components';
registerTabsElement();
\`\`\`

### Attributes
| Attribute | Type | Description |
|-----------|------|-------------|
| \`active-key\` | string | Currently active tab key |
| \`variant\` | standard, listing | Visual variant |
| \`aria-label\` | string | Accessible group label |

### Properties (JS)
| Property | Type | Description |
|----------|------|-------------|
| \`items\` | \`TabItem[]\` | Array of { key, label, disabled? } |
| \`activeKey\` | string | Get/set active tab |

### Events
| Event | Detail | Description |
|-------|--------|-------------|
| \`tab-change\` | \`{ key }\` | Fired when active tab changes |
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
