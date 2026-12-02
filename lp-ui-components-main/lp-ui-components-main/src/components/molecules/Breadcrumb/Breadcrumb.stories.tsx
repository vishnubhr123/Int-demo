import type { Meta, StoryObj } from '@storybook/react';
import { Breadcrumb } from './Breadcrumb';

const meta: Meta<typeof Breadcrumb> = {
  title: 'Molecules/Breadcrumb/React',
  component: Breadcrumb,
  parameters: { layout: 'padded' },
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof Breadcrumb>;

export const Default: Story = {
  render: () => (
    <Breadcrumb
      items={[
        { label: '', isHome: true, href: '/' },
        { label: 'Budget', href: '/budget' },
        { label: 'Department Detail' },
      ]}
    />
  ),
};

export const DeepNesting: Story = {
  name: 'Deep Nesting',
  render: () => (
    <Breadcrumb
      items={[
        { label: '', isHome: true, href: '/' },
        { label: 'Procurement', href: '/procurement' },
        { label: 'Invoices', href: '/procurement/invoices' },
        { label: 'INV-2026-0042' },
      ]}
    />
  ),
};

export const WithClickHandlers: Story = {
  name: 'With Click Handlers (SPA)',
  render: () => (
    <Breadcrumb
      items={[
        { label: '', isHome: true, onClick: () => alert('Navigate Home') },
        { label: 'Settings', onClick: () => alert('Navigate Settings') },
        { label: 'Notifications' },
      ]}
    />
  ),
};

export const SingleLevel: Story = {
  name: 'Single Level',
  render: () => <Breadcrumb items={[{ label: '', isHome: true, href: '/' }, { label: 'Dashboard' }]} />,
};
