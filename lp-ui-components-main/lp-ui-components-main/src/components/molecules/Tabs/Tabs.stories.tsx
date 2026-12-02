import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { Tabs } from './Tabs';
import type { TabItem } from './types';

const invoiceTabs: TabItem[] = [
  { key: 'invoices', label: 'Invoices' },
  { key: 'approvals', label: 'Approvals' },
  { key: 'payments', label: 'Payments' },
  { key: 'exceptions', label: 'Exceptions' },
  { key: 'history', label: 'History' },
];

const processingTabs: TabItem[] = [
  { key: 'processing', label: 'Processing Queue', count: 74 },
  { key: 'attention', label: 'Needs Attention', count: 35 },
  { key: 'training', label: 'OCR Training', count: 15 },
  { key: 'invalid', label: 'Invalid Files', count: 10 },
  { key: 'errors', label: 'Errors', count: 7 },
  { key: 'statements', label: 'Statements', count: 11 },
  { key: 'created', label: 'Created Invoices', count: 18 },
];

const statusTabs: TabItem[] = [
  { key: 'open', label: 'Open' },
  { key: 'matched', label: 'Matched' },
  { key: 'review', label: 'Needs Review' },
  { key: 'paid', label: 'Paid' },
  { key: 'archived', label: 'Archived', disabled: true },
];

const meta: Meta<typeof Tabs> = {
  title: 'Molecules/Tabs/React',
  component: Tabs,
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component: `
## Tabs

A page-level section switcher for organizing dense feature and data areas.

### React
\`\`\`tsx
import { Tabs } from 'lp-ui-components';

<Tabs
  items={[
    { key: 'invoices', label: 'Invoices' },
    { key: 'approvals', label: 'Approvals' },
    { key: 'payments', label: 'Payments' },
  ]}
  activeKey="invoices"
  onChange={setActiveTab}
  ariaLabel="Invoice sections"
/>
\`\`\`

### Variants
- **standard** – Bordered card-style tabs (69px, 6px radius)
- **listing** – Compact band tabs (56px, bottom border only)

### Keyboard
- **Arrow Left/Right** – Move focus between tabs
- **Home / End** – Jump to first/last tab
- **Enter / Space** – Activate focused tab
        `,
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    variant: { control: 'select', options: ['standard', 'listing'] },
  },
};

export default meta;
type Story = StoryObj<typeof Tabs>;

/**
 * Standard tabs – bordered card style
 */
export const Standard: Story = {
  render: () => {
    const TabStory = () => {
      const [active, setActive] = useState('invoices');
      return <Tabs items={invoiceTabs} activeKey={active} onChange={setActive} ariaLabel="Invoice sections" />;
    };
    return <TabStory />;
  },
};

/**
 * Listing variant – compact band, no border radius
 */
export const Listing: Story = {
  render: () => {
    const ListingStory = () => {
      const [active, setActive] = useState('open');
      return (
        <Tabs
          items={statusTabs}
          activeKey={active}
          onChange={setActive}
          variant="listing"
          ariaLabel="Document status"
        />
      );
    };
    return <ListingStory />;
  },
};

/**
 * With disabled tab
 */
export const WithDisabled: Story = {
  name: 'With Disabled Tab',
  render: () => {
    const DisabledStory = () => {
      const [active, setActive] = useState('open');
      return <Tabs items={statusTabs} activeKey={active} onChange={setActive} ariaLabel="Document status" />;
    };
    return <DisabledStory />;
  },
};

/**
 * Tabs with content panels
 */
export const WithPanels: Story = {
  name: 'With Content Panels',
  render: () => {
    const PanelStory = () => {
      const [active, setActive] = useState('invoices');
      return (
        <div>
          <Tabs items={invoiceTabs} activeKey={active} onChange={setActive} ariaLabel="Invoice sections" />
          <div
            role="tabpanel"
            id={`tabpanel-${active}`}
            aria-labelledby={`tab-${active}`}
            style={{
              padding: '20px',
              border: '1px solid #e3e6ed',
              borderTop: 0,
              borderRadius: '0 0 6px 6px',
              background: '#fff',
            }}
          >
            <p style={{ margin: 0, color: '#31374a', fontSize: '14px' }}>
              Content for <strong>{active}</strong> tab
            </p>
          </div>
        </div>
      );
    };
    return <PanelStory />;
  },
};

/**
 * Tabs with count badges – shows item counts next to each tab label.
 * The active tab displays its count in a primary-colored badge.
 */
export const WithCounts: Story = {
  name: 'With Count Badges',
  render: () => {
    const CountStory = () => {
      const [active, setActive] = useState('invalid');
      return (
        <Tabs
          items={processingTabs}
          activeKey={active}
          onChange={setActive}
          variant="listing"
          ariaLabel="Invoice processing queues"
        />
      );
    };
    return <CountStory />;
  },
};

/**
 * Active companion - an independent control beside the active tab only (design-system
 * page-tab-active-companion), for example a filter launcher. It is not a tab and the
 * active underline runs under it.
 */
export const WithActiveCompanion: Story = {
  name: 'With Active Companion',
  render: () => {
    const CompanionStory = () => {
      const [active, setActive] = useState('processing');
      return (
        <Tabs
          items={processingTabs}
          activeKey={active}
          onChange={setActive}
          variant="listing"
          ariaLabel="Invoice processing queues"
          activeCompanion={
            <button
              type="button"
              aria-label="Manage filters"
              style={{ border: 0, background: 'none', color: '#005390', cursor: 'pointer' }}
            >
              <i className="fa-solid fa-filter" aria-hidden="true" />
            </button>
          }
        />
      );
    };
    return <CompanionStory />;
  },
};
