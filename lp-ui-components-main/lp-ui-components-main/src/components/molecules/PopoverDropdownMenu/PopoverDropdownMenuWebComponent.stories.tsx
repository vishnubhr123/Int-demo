import { useEffect, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { registerPopoverDropdownMenuElement, LPPopoverDropdownMenuElement } from './PopoverDropdownMenuWebComponent';
import type { PopoverDropdownMenuEntry } from './types';

registerPopoverDropdownMenuElement();

const basicItems: PopoverDropdownMenuEntry[] = [
  { id: 'view', label: 'View Details', icon: 'eye' },
  { id: 'edit', label: 'Edit', icon: 'pen-to-square' },
  { id: 'duplicate', label: 'Duplicate', icon: 'copy' },
  { type: 'separator' },
  { id: 'archive', label: 'Archive', icon: 'archive' },
  { id: 'delete', label: 'Delete', icon: 'trash-can', destructive: true },
];

function WebComponentDemo({
  items,
  attrs = {},
}: Readonly<{
  items: PopoverDropdownMenuEntry[];
  attrs?: Record<string, string>;
}>) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    containerRef.current.innerHTML = '';

    const el = document.createElement('lp-popover-dropdown-menu') as LPPopoverDropdownMenuElement;
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    el.items = items;
    el.addEventListener('select', (e) =>
      console.log('Selected:', (e as CustomEvent<{ itemId: string }>).detail.itemId),
    );
    containerRef.current.appendChild(el);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div style={{ padding: '20px' }}>
      <h3 style={{ fontFamily: 'sans-serif', marginBottom: '12px' }}>{'<lp-popover-dropdown-menu>'} Web Component</h3>
      <p style={{ fontFamily: 'sans-serif', fontSize: '13px', color: '#525b75', marginBottom: '16px' }}>
        Set items via the JS property. Selection fires a <code>select</code> event with{' '}
        <code>e.detail.itemId</code>.
      </p>
      <div ref={containerRef} />
    </div>
  );
}

const meta: Meta = {
  title: 'Molecules/PopoverDropdownMenu/Web Component',
  parameters: { layout: 'fullscreen' },
  tags: ['autodocs'],
};
export default meta;
type Story = StoryObj;

/** Default 3-dot icon trigger. */
export const Default: Story = { render: () => <WebComponentDemo items={basicItems} /> };

/** Button trigger with a label and chevron. */
export const ButtonTrigger: Story = {
  render: () => (
    <WebComponentDemo
      items={basicItems}
      attrs={{ 'trigger-type': 'button', 'trigger-label': 'Actions' }}
    />
  ),
};

/** Aligned to bottom-start (left-aligned). */
export const BottomStartAlign: Story = {
  render: () => <WebComponentDemo items={basicItems} attrs={{ align: 'bottom-start' }} />,
};
