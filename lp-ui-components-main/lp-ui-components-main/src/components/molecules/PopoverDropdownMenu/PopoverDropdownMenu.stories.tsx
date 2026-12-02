import type { Meta, StoryObj } from '@storybook/react';
import React, { useState } from 'react';
import { PopoverDropdownMenu } from './PopoverDropdownMenu';
import type { PopoverDropdownMenuEntry } from './types';

const meta: Meta<typeof PopoverDropdownMenu> = {
  title: 'Molecules/PopoverDropdownMenu/React',
  component: PopoverDropdownMenu,
  tags: ['autodocs'],
  parameters: { layout: 'centered' },
};

export default meta;
type Story = StoryObj<typeof PopoverDropdownMenu>;

// ─── Sample items ─────────────────────────────────────────────────────────

const basicItems: PopoverDropdownMenuEntry[] = [
  { id: 'view', label: 'View Details', icon: 'eye' },
  { id: 'edit', label: 'Edit', icon: 'pen-to-square' },
  { id: 'duplicate', label: 'Duplicate', icon: 'copy' },
  { type: 'separator' },
  { id: 'archive', label: 'Archive', icon: 'archive' },
  { id: 'delete', label: 'Delete', icon: 'trash-can', destructive: true },
];

const fileItems: PopoverDropdownMenuEntry[] = [
  { id: 'download', label: 'Download', icon: 'download' },
  { id: 'share', label: 'Share', icon: 'share-nodes' },
  { id: 'print', label: 'Print', icon: 'print' },
  { type: 'separator' },
  { id: 'export', label: 'Export as CSV', icon: 'file-export' },
];

// ─── Stories ──────────────────────────────────────────────────────────────

/**
 * Default 3-dot icon trigger. Click to open the action menu.
 */
export const Default: Story = {
  args: {
    items: basicItems,
    onSelect: (id) => console.log(`Selected: ${id}`),
  },
};

/**
 * Button trigger with a label and chevron.
 */
export const ButtonTrigger: Story = {
  args: {
    items: fileItems,
    triggerType: 'button',
    triggerLabel: 'Export',
    onSelect: (id) => console.log(`Selected: ${id}`),
  },
};

/**
 * Menu with some disabled items.
 */
export const WithDisabledItems: Story = {
  args: {
    items: [
      { id: 'view', label: 'View Details', icon: 'eye' },
      { id: 'edit', label: 'Edit', icon: 'pen-to-square', disabled: true },
      { id: 'duplicate', label: 'Duplicate', icon: 'copy', disabled: true },
      { type: 'separator' },
      { id: 'delete', label: 'Delete', icon: 'trash-can', destructive: true },
    ],
    onSelect: (id) => console.log(`Selected: ${id}`),
  },
};

/**
 * Aligned to bottom-start (left-aligned).
 */
export const BottomStartAlign: Story = {
  args: {
    items: basicItems,
    align: 'bottom-start',
    onSelect: (id) => console.log(`Selected: ${id}`),
  },
};

/**
 * Multiple menus in a row to test positioning.
 */
export const MultipleMenus: Story = {
  name: 'Multiple Menus (Row)',
  render: () => (
    <div style={{ display: 'flex', gap: 24, alignItems: 'center' }}>
      <PopoverDropdownMenu items={basicItems} onSelect={(id) => console.log(id)} ariaLabel="Row 1 actions" />
      <PopoverDropdownMenu items={basicItems} onSelect={(id) => console.log(id)} ariaLabel="Row 2 actions" />
      <PopoverDropdownMenu items={basicItems} onSelect={(id) => console.log(id)} ariaLabel="Row 3 actions" />
    </div>
  ),
};

/**
 * Checkbox item (0.2.40): set `checked` on an item to render a checkbox before its label
 * (`role="menuitemcheckbox"`). Choosing it toggles in place and keeps the menu open; the host owns the value.
 */
const CheckboxItemDemo: React.FC = () => {
  const [training, setTraining] = useState(true);
  return (
      <PopoverDropdownMenu
        ariaLabel="Invoice actions"
        items={[
          { id: 'training', label: 'Model Training', checked: training },
          { type: 'separator' },
          { id: 'reset', label: 'Reset to Extracted Values', icon: 'rotate-left' },
        ]}
        onSelect={(id) => {
          if (id === 'training') setTraining((value) => !value);
        }}
      />
  );
};

export const CheckboxItem: Story = {
  render: () => <CheckboxItemDemo />,
};
