import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import React, { useState } from 'react';
import { PopoverDropdownMenu } from './PopoverDropdownMenu';
import type { PopoverDropdownMenuEntry } from './types';

afterEach(cleanup);

/** A host that owns the checkbox value, as consumers do. */
const CheckboxHost: React.FC<{ onReset: () => void }> = ({ onReset }) => {
  const [training, setTraining] = useState(true);
  const items: PopoverDropdownMenuEntry[] = [
    { id: 'training', label: 'Model Training', checked: training },
    { type: 'separator' },
    { id: 'reset', label: 'Reset to Extracted Values', icon: 'rotate-left' },
  ];
  return (
    <PopoverDropdownMenu
      ariaLabel="Invoice actions"
      items={items}
      onSelect={(id) => {
        if (id === 'training') setTraining((value) => !value);
        else onReset();
      }}
    />
  );
};

describe('PopoverDropdownMenu checkbox item', () => {
  it('renders a menuitemcheckbox with aria-checked and a checkbox box', () => {
    render(<CheckboxHost onReset={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Invoice actions' }));

    const item = screen.getByRole('menuitemcheckbox', { name: 'Model Training' });
    expect(item.getAttribute('aria-checked')).toBe('true');
    expect(item.querySelector('.lp-dropdown-menu__item-checkbox--checked')).not.toBeNull();
  });

  it('toggles in place and keeps the menu open', () => {
    render(<CheckboxHost onReset={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Invoice actions' }));

    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Model Training' }));

    const item = screen.getByRole('menuitemcheckbox', { name: 'Model Training' });
    expect(item.getAttribute('aria-checked')).toBe('false');
    expect(item.querySelector('.lp-dropdown-menu__item-checkbox--checked')).toBeNull();
    expect(screen.getByRole('button', { name: 'Invoice actions' }).getAttribute('aria-expanded')).toBe('true');
  });

  it('still closes the menu for a normal item', () => {
    const onReset = vi.fn();
    render(<CheckboxHost onReset={onReset} />);
    fireEvent.click(screen.getByRole('button', { name: 'Invoice actions' }));

    fireEvent.click(screen.getByRole('menuitem', { name: 'Reset to Extracted Values' }));

    expect(onReset).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Invoice actions' }).getAttribute('aria-expanded')).toBe('false');
  });

  it('does not toggle a disabled checkbox item', () => {
    const onSelect = vi.fn();
    render(
      <PopoverDropdownMenu
        ariaLabel="Invoice actions"
        items={[{ id: 'training', label: 'Model Training', checked: false, disabled: true }]}
        onSelect={onSelect}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Invoice actions' }));
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Model Training' }));
    expect(onSelect).not.toHaveBeenCalled();
  });
});
