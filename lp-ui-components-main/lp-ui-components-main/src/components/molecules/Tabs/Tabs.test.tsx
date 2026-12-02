import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { Tabs } from './Tabs';
import type { TabItem } from './types';

const ITEMS: TabItem[] = [
  { key: 'a', label: 'Alpha', count: 3 },
  { key: 'b', label: 'Beta' },
  { key: 'c', label: 'Gamma', disabled: true },
];

/** jsdom has no layout: give the strip, the active tab and the companion fractional geometry. */
function stubLayout() {
  const rect = (left: number, width: number) =>
    ({ left, width, right: left + width, top: 0, bottom: 0, height: 0, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;
  const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.id === 'tab-b') return rect(110.4, 80.3);
    if (this.hasAttribute('data-tab-companion')) return rect(0, 40.5);
    if (this.classList.contains('lp-tabs--with-companion')) return rect(10, 500);
    return rect(0, 0);
  });
  const parentSpy = vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.hasAttribute('data-tab-companion') ? (this.parentElement as Element) : null;
  });
  return () => {
    rectSpy.mockRestore();
    parentSpy.mockRestore();
  };
}
/** The test setup stubs ResizeObserver as a no-op; this one reports each observed element once. */
class ImmediateResizeObserver {
  constructor(private readonly callback: ResizeObserverCallback) {}
  observe() {
    this.callback([], this as unknown as ResizeObserver);
  }
  unobserve() {}
  disconnect() {}
}

describe('Tabs activeCompanion', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps the original markup when the prop is omitted', () => {
    const { container } = render(<Tabs items={ITEMS} activeKey="a" ariaLabel="Sections" />);
    expect(container.querySelector('[data-tab-companion]')).toBeNull();
    const tablist = screen.getByRole('tablist', { name: 'Sections' });
    expect(tablist.classList.contains('lp-tabs')).toBe(true);
    expect(tablist.classList.contains('lp-tabs--with-companion')).toBe(false);
  });

  it('renders the companion once, outside the tablist, which owns only tabs', () => {
    const { container } = render(
      <Tabs
        items={ITEMS}
        activeKey="b"
        ariaLabel="Sections"
        activeCompanion={<button type="button">Filters</button>}
      />,
    );
    const companions = container.querySelectorAll('[data-tab-companion]');
    expect(companions).toHaveLength(1);
    const tablist = screen.getByRole('tablist', { name: 'Sections' });
    expect(tablist.contains(companions[0])).toBe(false);
    expect(Array.from(tablist.children).every((child) => child.getAttribute('role') === 'tab')).toBe(true);
    expect(screen.getByRole('button', { name: 'Filters' })).toBeTruthy();
  });

  it('places the companion after the active tab and reserves its width', () => {
    const restore = stubLayout();
    vi.stubGlobal('ResizeObserver', ImmediateResizeObserver);
    const { container } = render(
      <Tabs items={ITEMS} activeKey="b" ariaLabel="Sections" activeCompanion={<i>icon</i>} />,
    );
    const companion = container.querySelector<HTMLElement>('[data-tab-companion]')!;
    // Right edge of the active tab (110.4 + 80.3) relative to the strip (10), unrounded.
    expect(parseFloat(companion.style.left)).toBeCloseTo(180.7, 5);
    expect(screen.getByRole('tab', { name: 'Beta' }).style.marginRight).toBe('40.5px');
    expect(screen.getByRole('tab', { name: /Alpha/ }).style.marginRight).toBe('');
    restore();
    vi.unstubAllGlobals();
  });

  it('hides the companion when no tab matches activeKey', () => {
    const { container } = render(
      <Tabs items={ITEMS} activeKey="missing" ariaLabel="Sections" activeCompanion={<i>icon</i>} />,
    );
    expect(container.querySelector('[data-tab-companion]')).toBeNull();
    expect(screen.getByRole('tablist').classList.contains('lp-tabs')).toBe(true);
  });

  it('does not change the active tab when the companion is clicked', () => {
    const onChange = vi.fn();
    render(
      <Tabs
        items={ITEMS}
        activeKey="a"
        onChange={onChange}
        ariaLabel="Sections"
        activeCompanion={<button type="button">Filters</button>}
      />,
    );
    expect(screen.getAllByRole('tab')).toHaveLength(ITEMS.length);
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('marks only the active tab so its underline can run into the companion', () => {
    render(<Tabs items={ITEMS} activeKey="a" ariaLabel="Sections" activeCompanion={<i>icon</i>} />);
    expect(screen.getByRole('tab', { name: /Alpha/ }).classList.contains('lp-tabs__tab--has-companion')).toBe(true);
    expect(screen.getByRole('tab', { name: 'Beta' }).classList.contains('lp-tabs__tab--has-companion')).toBe(false);
  });

  it('keeps arrow-key navigation among the tabs only', () => {
    render(
      <Tabs
        items={ITEMS}
        activeKey="a"
        ariaLabel="Sections"
        activeCompanion={<button type="button">Filters</button>}
      />,
    );
    const alpha = screen.getByRole('tab', { name: /Alpha/ });
    alpha.focus();
    fireEvent.keyDown(alpha, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Beta' }));
  });
});
