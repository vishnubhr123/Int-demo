import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  RowSizePanel,
  ROW_SIZE_OPTIONS,
  RECOMMENDED_ROW_SIZE,
  computeRowSizePanelPosition,
} from './RowSizePanel';
import type { DensityTier } from '../theme';

const anchor = { x: 100, y: 50, width: 24, height: 24 };

function renderPanel(overrides: Partial<React.ComponentProps<typeof RowSizePanel>> = {}) {
  const onChange = vi.fn();
  const onClose = vi.fn();
  const utils = render(
    <RowSizePanel
      open
      density="comfortable"
      onChange={onChange}
      onClose={onClose}
      anchor={anchor}
      ariaLabel="Test grid"
      {...overrides}
    />,
  );
  return { onChange, onClose, ...utils };
}

describe('RowSizePanel', () => {
  it('renders nothing when closed', () => {
    const { container } = renderPanel({ open: false });
    expect(container.querySelector('.lp-datagrid-row-size-panel')).toBeNull();
  });

  it('renders a labelled dialog with every row-size option when open', () => {
    renderPanel();
    // getByRole throws if the element is absent, so these are presence assertions.
    const dialog = screen.getByRole('dialog', { name: 'Row Size' });
    expect(dialog).not.toBeNull();
    for (const option of ROW_SIZE_OPTIONS) {
      expect(screen.getByRole('radio', { name: option.label })).not.toBeNull();
    }
  });

  it('marks the current density as the checked radio', () => {
    renderPanel({ density: 'compact' });
    const compact = screen.getByRole('radio', { name: 'Compact' }) as HTMLInputElement;
    expect(compact.checked).toBe(true);
  });

  it('calls onChange with the selected density', () => {
    const { onChange } = renderPanel({ density: 'comfortable' });
    fireEvent.click(screen.getByRole('radio', { name: 'Compact' }));
    expect(onChange).toHaveBeenCalledWith<[DensityTier]>('compact');
  });

  it('reset-to-recommended calls onChange with the recommended density', () => {
    const { onChange } = renderPanel({ density: 'ultra-compact' });
    fireEvent.click(screen.getByRole('button', { name: 'Reset to recommended' }));
    expect(onChange).toHaveBeenCalledWith<[DensityTier]>(RECOMMENDED_ROW_SIZE);
  });

  it('close button calls onClose', () => {
    const { onClose } = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Close row size' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Escape closes the panel', () => {
    const { onClose } = renderPanel();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('an outside pointerdown does NOT close the panel', async () => {
    // Regression guard for the refresh-flash bug: a refresh is driven by a
    // click (pointerdown) on a control outside the panel. The design-system
    // panel never light-dismisses on outside pointer, so neither does this one.
    // The old code deferred an outside-click listener by one animation frame,
    // so flush a frame before asserting to defeat any such re-introduction.
    const { onClose } = renderPanel();
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    fireEvent.pointerDown(document.body);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('positions the panel beneath the anchor', () => {
    renderPanel();
    const dialog = screen.getByRole('dialog', { name: 'Row Size' }) as HTMLElement;
    // top = anchor.y + anchor.height + 8 = 50 + 24 + 8
    expect(dialog.style.top).toBe('82px');
    // left clamps to the anchor x within the viewport gutter.
    expect(dialog.style.left).toBe('100px');
    expect(dialog.dataset.placement).toBe('bottom');
  });
});

describe('RowSizePanel portal + positioning', () => {
  const PANEL_SIZE = { width: 352, height: 260 };
  let restoreRect: (() => void) | null = null;

  /** jsdom has no layout: give the panel surface a real size. */
  function mockPanelSize() {
    const original = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      if (this.classList.contains('lp-datagrid-row-size-panel')) {
        return { x: 0, y: 0, top: 0, left: 0, right: PANEL_SIZE.width, bottom: PANEL_SIZE.height, ...PANEL_SIZE, toJSON: () => ({}) } as DOMRect;
      }
      return original.call(this);
    };
    restoreRect = () => {
      HTMLElement.prototype.getBoundingClientRect = original;
    };
  }

  beforeEach(() => {
    mockPanelSize();
    // jsdom defaults (1024 x 768), set explicitly for clarity.
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 768 });
  });

  afterEach(() => {
    restoreRect?.();
    restoreRect = null;
  });

  function renderInTransformedHost(props: Partial<React.ComponentProps<typeof RowSizePanel>> = {}) {
    const host = document.createElement('div');
    host.style.transform = 'translateZ(0)';
    host.style.overflow = 'auto';
    host.style.height = '120px';
    document.body.appendChild(host);
    const onClose = vi.fn();
    const utils = render(
      <RowSizePanel
        open
        density="compact"
        onChange={vi.fn()}
        onClose={onClose}
        anchor={anchor}
        ariaLabel="Test grid"
        {...props}
      />,
      { container: host },
    );
    return { host, onClose, ...utils };
  }

  it('portals the panel to document.body, outside a transformed / overflow host', () => {
    const { host } = renderInTransformedHost();
    const dialog = screen.getByRole('dialog', { name: 'Row Size' });
    expect(host.contains(dialog)).toBe(false);
    expect(dialog.parentElement).toBe(document.body);
    host.remove();
  });

  it('carries its own <style> block inside the portal (Shadow DOM safe)', () => {
    const { host } = renderInTransformedHost();
    const dialog = screen.getByRole('dialog', { name: 'Row Size' });
    const style = dialog.previousElementSibling;
    expect(style?.tagName).toBe('STYLE');
    expect(style?.textContent).toContain('.lp-datagrid-row-size-panel');
    expect(style?.textContent).toContain('position: fixed');
    host.remove();
  });

  it('renders inline when portalContainer is null', () => {
    const { host } = renderInTransformedHost({ portalContainer: null });
    expect(host.contains(screen.getByRole('dialog', { name: 'Row Size' }))).toBe(true);
    host.remove();
  });

  it('anchors under the live trigger element rect', () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    trigger.getBoundingClientRect = () =>
      ({ x: 300, y: 120, left: 300, top: 120, width: 24, height: 24, right: 324, bottom: 144, toJSON: () => ({}) }) as DOMRect;
    const { host } = renderInTransformedHost({ anchorElement: trigger });
    const dialog = screen.getByRole('dialog', { name: 'Row Size' }) as HTMLElement;
    expect(dialog.style.top).toBe('152px'); // 120 + 24 + 8
    expect(dialog.style.left).toBe('300px');
    host.remove();
    trigger.remove();
  });

  it('re-anchors after a density change moves the trigger', async () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    let top = 120;
    trigger.getBoundingClientRect = () =>
      ({ x: 300, y: top, left: 300, top, width: 24, height: 24, right: 324, bottom: top + 24, toJSON: () => ({}) }) as DOMRect;
    const { host, rerender } = renderInTransformedHost({ anchorElement: trigger });
    const dialog = screen.getByRole('dialog', { name: 'Row Size' }) as HTMLElement;
    expect(dialog.style.top).toBe('152px');
    // A smaller header (denser rows) moves the trigger up.
    top = 110;
    rerender(
      <RowSizePanel
        open
        density="ultra-compact"
        onChange={vi.fn()}
        onClose={vi.fn()}
        anchor={anchor}
        anchorElement={trigger}
        ariaLabel="Test grid"
      />,
    );
    await waitFor(() => expect(dialog.style.top).toBe('142px'));
    host.remove();
    trigger.remove();
  });

  it('flips above the trigger when there is no room below', () => {
    // Trigger near the bottom: below would be 700 + 24 + 8 = 732; 732 + 260 > 768 - 16.
    const { host } = renderInTransformedHost({ anchor: { x: 100, y: 700, width: 24, height: 24 } });
    const dialog = screen.getByRole('dialog', { name: 'Row Size' }) as HTMLElement;
    expect(dialog.dataset.placement).toBe('top');
    expect(dialog.style.top).toBe('432px'); // 700 - 8 - 260
    host.remove();
  });

  it('clamps horizontally near the right viewport edge', () => {
    const { host } = renderInTransformedHost({ anchor: { x: 1000, y: 50, width: 24, height: 24 } });
    const dialog = screen.getByRole('dialog', { name: 'Row Size' }) as HTMLElement;
    expect(dialog.style.left).toBe(`${1024 - 352 - 16}px`);
    host.remove();
  });

  it('Escape closes and restores focus to the trigger', async () => {
    const trigger = document.createElement('button');
    document.body.appendChild(trigger);
    const { host, onClose } = renderInTransformedHost({ restoreFocusTo: trigger });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    expect(document.activeElement).toBe(trigger);
    host.remove();
    trigger.remove();
  });

  it('clicks inside the portaled panel do not close it', () => {
    const { host, onClose } = renderInTransformedHost();
    fireEvent.pointerDown(screen.getByRole('radio', { name: 'Dense' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Dense' }));
    expect(onClose).not.toHaveBeenCalled();
    host.remove();
  });
});

describe('computeRowSizePanelPosition', () => {
  const viewport = { width: 1024, height: 768 };
  const size = { width: 352, height: 260 };

  it('places below and left-aligned when it fits', () => {
    expect(computeRowSizePanelPosition({ x: 200, y: 100, width: 24, height: 24 }, size, viewport)).toEqual({
      x: 200,
      y: 132,
      placement: 'bottom',
    });
  });

  it('stays below (clamped) when neither side fits', () => {
    const tall = { width: 352, height: 700 };
    const result = computeRowSizePanelPosition({ x: 200, y: 300, width: 24, height: 24 }, tall, viewport);
    expect(result.placement).toBe('bottom');
    expect(result.y).toBe(768 - 700 - 16);
  });

  it('clamps to the left gutter', () => {
    expect(computeRowSizePanelPosition({ x: -40, y: 100, width: 24, height: 24 }, size, viewport).x).toBe(16);
  });
});
