import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { SplitActionButton } from './SplitActionButton';
import { registerSplitActionButtonElement, LPSplitActionButtonElement } from './SplitActionButtonWebComponent';
import type { SplitActionEntry } from './types';

const ACTIONS: SplitActionEntry[] = [
  { id: 'next', label: 'Submit and next invoice (default)' },
  { id: 'list', label: 'Submit and return to list' },
  { type: 'separator' },
  { id: 'attention', label: 'Send to Needs Attention' },
  { id: 'dismiss', label: 'Dismiss', destructive: true, disabled: true },
];

afterEach(cleanup);

describe('SplitActionButton (React)', () => {
  it('renders the primary label and a chevron trigger', () => {
    render(<SplitActionButton primaryLabel="Submit and next invoice" menuItems={ACTIONS} />);
    expect(screen.getByText('Submit and next invoice')).toBeDefined();
    // The group exposes an accessible label and role.
    const group = screen.getByRole('group', { name: 'More actions' });
    expect(group).toBeDefined();
  });

  it('runs the primary action on primary click without opening the menu', () => {
    const onPrimaryClick = vi.fn();
    const onMenuSelect = vi.fn();
    render(
      <SplitActionButton
        primaryLabel="Submit and next invoice"
        menuItems={ACTIONS}
        onPrimaryClick={onPrimaryClick}
        onMenuSelect={onMenuSelect}
      />,
    );
    fireEvent.click(screen.getByText('Submit and next invoice'));
    expect(onPrimaryClick).toHaveBeenCalledTimes(1);
    expect(onMenuSelect).not.toHaveBeenCalled();
    // Menu is not open: PopoverDropdownMenu keeps items in the DOM but marks the surface
    // closed via aria-hidden and the trigger via aria-expanded=false.
    const trigger = screen.getByRole('button', { name: 'More actions' });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    const surface = document.querySelector('.lp-dropdown-menu__surface');
    expect(surface?.getAttribute('aria-hidden')).toBe('true');
    expect(surface?.classList.contains('lp-dropdown-menu__surface--open')).toBe(false);
  });

  it('opens the menu and fires onMenuSelect immediately with the item id', async () => {
    const onMenuSelect = vi.fn();
    render(
      <SplitActionButton primaryLabel="Submit and next invoice" menuItems={ACTIONS} onMenuSelect={onMenuSelect} />,
    );
    // Open via the chevron trigger (the menu trigger button).
    const trigger = screen.getByRole('button', { name: 'More actions' });
    fireEvent.click(trigger);
    const item = await screen.findByText('Submit and return to list');
    fireEvent.click(item);
    expect(onMenuSelect).toHaveBeenCalledTimes(1);
    expect(onMenuSelect).toHaveBeenCalledWith('list');
  });

  it('does not fire onMenuSelect for a disabled item', async () => {
    const onMenuSelect = vi.fn();
    render(
      <SplitActionButton primaryLabel="Submit and next invoice" menuItems={ACTIONS} onMenuSelect={onMenuSelect} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    const disabledItem = await screen.findByText('Dismiss');
    fireEvent.click(disabledItem);
    expect(onMenuSelect).not.toHaveBeenCalled();
  });

  it('disables both segments when disabled', () => {
    const onPrimaryClick = vi.fn();
    const onMenuSelect = vi.fn();
    render(
      <SplitActionButton
        primaryLabel="Submit and next invoice"
        menuItems={ACTIONS}
        disabled
        onPrimaryClick={onPrimaryClick}
        onMenuSelect={onMenuSelect}
      />,
    );
    const primary = screen.getByText('Submit and next invoice').closest('button');
    expect(primary?.disabled).toBe(true);
    const trigger = screen.getByRole('button', { name: 'More actions' });
    expect((trigger as HTMLButtonElement).disabled).toBe(true);

    // The menu cannot open and no selection fires when the whole control is disabled.
    fireEvent.click(trigger);
    const surface = document.querySelector('.lp-dropdown-menu__surface');
    expect(surface?.classList.contains('lp-dropdown-menu__surface--open')).toBe(false);
    expect(onMenuSelect).not.toHaveBeenCalled();
    expect(onPrimaryClick).not.toHaveBeenCalled();
  });

  it('renders the divider chevron segment fused with the primary', () => {
    const { container } = render(
      <SplitActionButton primaryLabel="Submit and next invoice" menuItems={ACTIONS} />,
    );
    // Primary Button segment present and squared on its right edge via the fused class.
    expect(container.querySelector('.lp-split-action__primary')).not.toBeNull();
    // Chevron segment is the PopoverDropdownMenu wrapper carrying our divider class.
    const chevronWrapper = container.querySelector('.lp-split-action__chevron.lp-dropdown-menu');
    expect(chevronWrapper).not.toBeNull();
    // The chevron glyph is rendered inside the custom trigger.
    expect(container.querySelector('.lp-split-action__chevron-glyph')).not.toBeNull();
  });

  it('uses a custom menuAriaLabel on the group and trigger', () => {
    render(
      <SplitActionButton
        primaryLabel="Submit"
        menuItems={ACTIONS}
        menuAriaLabel="More invoice actions"
      />,
    );
    expect(screen.getByRole('group', { name: 'More invoice actions' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'More invoice actions' })).toBeDefined();
  });

  it('with primaryDisabled, disables only the primary while the menu stays operable', async () => {
    const onPrimaryClick = vi.fn();
    const onMenuSelect = vi.fn();
    render(
      <SplitActionButton
        primaryDisabled
        primaryLabel="Submit and next invoice"
        menuItems={ACTIONS}
        onPrimaryClick={onPrimaryClick}
        onMenuSelect={onMenuSelect}
      />,
    );
    // Primary segment is disabled.
    const primary = screen.getByText('Submit and next invoice').closest('button');
    expect(primary?.disabled).toBe(true);
    // Chevron stays enabled and the menu opens.
    const trigger = screen.getByRole('button', { name: 'More actions' });
    expect((trigger as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(trigger);
    const item = await screen.findByText('Submit and return to list');
    fireEvent.click(item);
    expect(onMenuSelect).toHaveBeenCalledWith('list');
    // Whole-control disabled class is NOT applied for primary-only disable.
    const group = screen.getByRole('group', { name: 'More actions' });
    expect(group.classList.contains('lp-split-action--disabled')).toBe(false);
  });

  it('applies the variant class to the wrapper so the chevron mirrors the variant', () => {
    const { container } = render(
      <SplitActionButton variant="danger" primaryLabel="Delete" menuItems={ACTIONS} />,
    );
    expect(container.querySelector('.lp-split-action--danger')).not.toBeNull();
  });
});

describe('<lp-split-action-button> (Web Component)', () => {
  it('registers the custom element', () => {
    registerSplitActionButtonElement();
    expect(customElements.get('lp-split-action-button')).toBe(LPSplitActionButtonElement);
  });

  it('renders the primary label from the attribute into the shadow root', async () => {
    registerSplitActionButtonElement();
    const el = document.createElement('lp-split-action-button') as LPSplitActionButtonElement;
    el.setAttribute('primary-label', 'Submit and next invoice');
    el.menuItems = ACTIONS;
    document.body.appendChild(el);
    await waitFor(() => {
      expect(el.shadowRoot?.textContent).toContain('Submit and next invoice');
    });
    el.remove();
  });

  it('emits a composed primary-click event', async () => {
    registerSplitActionButtonElement();
    const el = document.createElement('lp-split-action-button') as LPSplitActionButtonElement;
    el.setAttribute('primary-label', 'Submit and next invoice');
    el.menuItems = ACTIONS;
    document.body.appendChild(el);

    const handler = vi.fn();
    el.addEventListener('primary-click', handler);

    await waitFor(() => {
      const btn = el.shadowRoot?.querySelector('.lp-split-action__primary') as HTMLButtonElement | null;
      expect(btn).not.toBeNull();
    });
    const btn = el.shadowRoot!.querySelector('.lp-split-action__primary') as HTMLButtonElement;
    btn.click();
    expect(handler).toHaveBeenCalledTimes(1);
    el.remove();
  });

  it('emits a composed menu-select event carrying detail.itemId', async () => {
    registerSplitActionButtonElement();
    const el = document.createElement('lp-split-action-button') as LPSplitActionButtonElement;
    el.setAttribute('primary-label', 'Submit and next invoice');
    el.menuItems = [
      { id: 'next', label: 'Submit and next invoice (default)' },
      { id: 'list', label: 'Submit and return to list' },
    ];
    document.body.appendChild(el);

    const handler = vi.fn();
    el.addEventListener('menu-select', handler as EventListener);

    // Open the menu via the chevron trigger inside the shadow root, then select an item.
    await waitFor(() => {
      expect(el.shadowRoot?.querySelector('.lp-dropdown-menu__trigger')).not.toBeNull();
    });
    const trigger = el.shadowRoot!.querySelector('.lp-dropdown-menu__trigger') as HTMLButtonElement;
    trigger.click();

    let item: HTMLElement | null = null;
    await waitFor(() => {
      item = Array.from(el.shadowRoot!.querySelectorAll('.lp-dropdown-menu__item')).find(
        (n) => n.textContent === 'Submit and return to list',
      ) as HTMLElement;
      expect(item).toBeTruthy();
    });
    item!.click();

    expect(handler).toHaveBeenCalledTimes(1);
    const evt = handler.mock.calls[0][0] as CustomEvent<{ itemId: string }>;
    expect(evt.detail.itemId).toBe('list');
    expect(evt.bubbles).toBe(true);
    expect(evt.composed).toBe(true);
    el.remove();
  });

  it('throws a descriptive error on a malformed menu-items attribute (fail loud)', () => {
    registerSplitActionButtonElement();
    const el = document.createElement('lp-split-action-button') as LPSplitActionButtonElement;

    // A malformed JSON attribute must throw a descriptive error rather than
    // silently rendering an empty menu (fail loud, NFR-4). jsdom runs custom
    // element reactions and surfaces a throw during connection as a global
    // "error" event, so capture it there.
    el.setAttribute('primary-label', 'Submit');
    el.setAttribute('menu-items', '{ not valid json');

    const errors: Error[] = [];
    const onError = (e: ErrorEvent) => {
      errors.push(e.error ?? new Error(e.message));
      e.preventDefault();
    };
    window.addEventListener('error', onError);
    try {
      document.body.appendChild(el);
    } catch (err) {
      // Some environments propagate synchronously; record either path.
      errors.push(err as Error);
    } finally {
      window.removeEventListener('error', onError);
      el.remove();
    }

    expect(errors.length).toBeGreaterThan(0);
    expect(errors.some((e) => /invalid "menu-items" attribute/.test(e.message))).toBe(true);
  });
});
