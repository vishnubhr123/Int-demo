import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PageHeader } from './PageHeader';

/** The injected stylesheet text, so the height rules can be asserted without a layout engine. */
function injectedCss(container: HTMLElement): string {
  return container.querySelector('style')?.textContent ?? '';
}

describe('PageHeader', () => {
  it('renders the title as the single h1 and the actions slot', () => {
    render(<PageHeader title="Invoice 1" actions={<button type="button">Save</button>} />);

    expect(screen.getByRole('heading', { level: 1, name: 'Invoice 1' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
  });

  it('keeps the default 70px minimum height, so existing consumers look the same', () => {
    const { container } = render(<PageHeader title="Invoice 1" />);
    const css = injectedCss(container);

    expect(container.querySelector('header')?.className).toBe('lp-page-header');
    expect(css).toMatch(/\.lp-page-header\s*\{[^}]*min-height:\s*70px/);
    // A minimum, never a fixed height: a wrapped title and action row must be able to grow the header.
    expect(css).not.toMatch(/\.lp-page-header\s*\{[^}]*[^-]height:\s*70px/);
  });

  it('opts into the design-system 56px minimum with compact', () => {
    const { container } = render(<PageHeader title="Invoice 1" compact />);
    const css = injectedCss(container);

    expect(container.querySelector('header')?.className).toBe('lp-page-header lp-page-header--compact');
    expect(css).toMatch(/\.lp-page-header--compact\s*\{[^}]*min-height:\s*56px/);
  });

  it('keeps a caller className alongside the compact modifier', () => {
    const { container } = render(<PageHeader title="Invoice 1" compact className="host-header" />);

    expect(container.querySelector('header')?.className).toBe(
      'lp-page-header lp-page-header--compact host-header',
    );
  });

  it('omits the actions container when there are no actions', () => {
    const { container } = render(<PageHeader title="Invoice 1" />);

    expect(container.querySelector('.lp-page-header__actions')).toBeNull();
  });
});
