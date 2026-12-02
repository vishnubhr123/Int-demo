import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useCallback, useRef } from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { DataGridHorizontalScrubber, type DataGridHorizontalScrubberProps } from './DataGridHorizontalScrubber';
import { computeScrubberGeometry, type ScrubberMetrics } from './geometry';
import { SCRUBBER_CLEARANCE_ATTR, SCRUBBER_OVERFLOW_ATTR } from './dom';

// ─── AG Grid 36-shaped fixture with a faked layout (jsdom has none) ──────────────────────────────

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Mutable layout the faked getters read, so a test can change it between frames. */
interface Layout {
  container: Box & { clientLeft: number; clientTop: number; clientHeight: number };
  viewport: Box & { clientWidth: number; scrollWidth: number };
  root: Box;
  hScroll: Box;
  pinnedBottom: Box;
}

/** A 400px-wide native viewport over 1000px of columns (max scroll 600), 20px from the border. */
function defaultLayout(): Layout {
  return {
    container: { left: 10, top: 20, width: 422, height: 302, clientLeft: 1, clientTop: 1, clientHeight: 300 },
    viewport: { left: 31, top: 305, width: 400, height: 16, clientWidth: 400, scrollWidth: 1000 },
    root: { left: 11, top: 21, width: 420, height: 300 },
    hScroll: { left: 11, top: 305, width: 420, height: 16 },
    pinnedBottom: { left: 11, top: 305, width: 420, height: 0 },
  };
}

const toRect = ({ left, top, width, height }: Box) =>
  ({ x: left, y: top, left, top, width, height, right: left + width, bottom: top + height, toJSON: () => ({}) }) as DOMRect;

function getter(element: HTMLElement, key: string, read: () => number): void {
  Object.defineProperty(element, key, { configurable: true, get: read });
}

function div(className: string, ...children: HTMLElement[]): HTMLElement {
  const element = document.createElement('div');
  if (className) element.className = className;
  element.append(...children);
  return element;
}

interface GridFixture {
  host: HTMLElement;
  gridViewport: HTMLElement;
  scrollingContainer: HTMLElement;
  pinnedBottom: HTMLElement;
  root: HTMLElement;
  hScroll: HTMLElement;
  viewport: HTMLElement;
  scrollContainer: HTMLElement;
}

function buildGrid(layout: Layout, { direction = 'ag-ltr', pinnedRows = false } = {}): GridFixture {
  const scrollingContainer = div('ag-grid-scrolling-container');
  const pinnedBottom = div(`ag-grid-pinned-bottom-rows${pinnedRows ? '' : ' ag-hidden'}`);
  const gridViewport = div(
    'ag-grid-viewport',
    div('ag-grid-scrollable-area', div('ag-grid-pinned-top-rows'), div('ag-grid-scrolling-rows', scrollingContainer), pinnedBottom),
  );
  gridViewport.setAttribute('role', 'grid');
  const scrollContainer = div('ag-body-horizontal-scroll-container');
  const viewport = div('ag-body-horizontal-scroll-viewport', scrollContainer);
  const hScroll = div('ag-body-horizontal-scroll', viewport);
  const root = div('ag-root', gridViewport, hScroll);
  const host = div('', div(`ag-styled-root ${direction}`, div('ag-root-wrapper', div('ag-root-wrapper-body', root), div('ag-paging-panel'))));

  viewport.getBoundingClientRect = () => toRect(layout.viewport);
  getter(viewport, 'clientWidth', () => layout.viewport.clientWidth);
  getter(viewport, 'scrollWidth', () => layout.viewport.scrollWidth);
  root.getBoundingClientRect = () => toRect(layout.root);
  hScroll.getBoundingClientRect = () => toRect(layout.hScroll);
  pinnedBottom.getBoundingClientRect = () => toRect(layout.pinnedBottom);
  return { host, gridViewport, scrollingContainer, pinnedBottom, root, hScroll, viewport, scrollContainer };
}

interface HarnessProps extends Partial<Omit<DataGridHorizontalScrubberProps, 'containerRef'>> {
  layout: Layout;
  grid: GridFixture | null;
}

/** A `.lp-datagrid-container` holding the fixture (appended before effects run) and the scrubber. */
function Harness({ layout, grid, connectKey = 'grid', ariaLabel, ariaValueText }: Readonly<HarnessProps>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const setContainer = useCallback(
    (element: HTMLDivElement | null) => {
      containerRef.current = element;
      if (!element) return;
      element.getBoundingClientRect = () => toRect(layout.container);
      getter(element, 'clientLeft', () => layout.container.clientLeft);
      getter(element, 'clientTop', () => layout.container.clientTop);
      getter(element, 'clientHeight', () => layout.container.clientHeight);
    },
    [layout],
  );
  const setHost = useCallback(
    (host: HTMLDivElement | null) => {
      if (host && grid && grid.host.parentElement !== host) host.appendChild(grid.host);
    },
    [grid],
  );
  return (
    <div className="lp-datagrid-container" ref={setContainer}>
      <div data-testid="grid-host" ref={setHost} />
      <DataGridHorizontalScrubber
        containerRef={containerRef}
        connectKey={connectKey}
        ariaLabel={ariaLabel}
        ariaValueText={ariaValueText}
      />
    </div>
  );
}

const nextFrame = () =>
  act(() => {
    vi.advanceTimersToNextFrame();
  });
const scrubber = () => document.querySelector<HTMLElement>('[role="scrollbar"]');
const container = () => document.querySelector<HTMLElement>('.lp-datagrid-container')!;
const steps = () => [...scrubber()!.querySelectorAll<HTMLElement>('.lp-datagrid-scrubber__step')];
const cssVar = (name: string) => scrubber()!.style.getPropertyValue(`--lp-datagrid-scrubber-${name}`);

/** Metrics the default layout measures at `scrollLeft`. */
function expectedMetrics(layout: Layout, scrollLeft = 0): ScrubberMetrics {
  const maxScrollLeft = layout.viewport.scrollWidth - layout.viewport.clientWidth;
  return {
    clientWidth: layout.viewport.clientWidth,
    scrollWidth: layout.viewport.scrollWidth,
    maxScrollLeft,
    scrollLeft,
    viewportOffsetLeft: layout.viewport.left - (layout.container.left + layout.container.clientLeft),
    pinnedBottomHeight: 0,
    bottomInset: 0,
    scrollbarSize: 16,
  };
}

async function mountScrubber(props: Partial<HarnessProps> = {}) {
  const layout = props.layout ?? defaultLayout();
  const grid = props.grid === undefined ? buildGrid(layout) : props.grid;
  const utils = render(<Harness {...props} layout={layout} grid={grid} />);
  await nextFrame();
  return { ...utils, layout, grid: grid! };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
});

afterEach(() => {
  cleanup();
  // Restore spies (some wrap the fake rAF functions) before uninstalling the fake timers.
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('DataGridHorizontalScrubber', () => {
  it('renders nothing while the columns fit', async () => {
    const layout = defaultLayout();
    layout.viewport.scrollWidth = 401; // 1px of overflow is below the threshold
    const { grid } = await mountScrubber({ layout });

    expect(scrubber()).toBeNull();
    expect(container().hasAttribute(SCRUBBER_OVERFLOW_ATTR)).toBe(false);
    expect(grid.scrollingContainer.hasAttribute(SCRUBBER_CLEARANCE_ATTR)).toBe(false);
  });

  it('renders the scrollbar contract while the columns overflow', async () => {
    const { grid, layout } = await mountScrubber();
    const element = scrubber()!;
    const geometry = computeScrubberGeometry(expectedMetrics(layout));

    expect(element.parentElement).toBe(container());
    expect(element.getAttribute('aria-label')).toBe('Scroll grid horizontally');
    expect(element.getAttribute('aria-orientation')).toBe('horizontal');
    expect(element.getAttribute('aria-valuemin')).toBe('0');
    expect(element.getAttribute('aria-valuemax')).toBe('600');
    expect(element.getAttribute('aria-valuenow')).toBe('0');
    expect(element.getAttribute('aria-valuetext')).toBe('0% horizontally scrolled');
    expect(element.getAttribute('tabindex')).toBe('0');
    expect(grid.gridViewport.id).toMatch(/^lp-datagrid-scrubber-target-/);
    expect(element.getAttribute('aria-controls')).toBe(grid.gridViewport.id);

    expect(element.querySelectorAll('.lp-datagrid-scrubber__grip-bar')).toHaveLength(3);
    expect(steps().map((step) => [step.dataset.direction, step.getAttribute('aria-hidden')])).toEqual([
      ['start', 'true'],
      ['end', 'true'],
    ]);
    expect(element.querySelector('.lp-datagrid-scrubber__visual')?.getAttribute('aria-hidden')).toBe('true');
    expect(element.querySelectorAll('button')).toHaveLength(0);
    expect(element.getAttribute('style')).not.toMatch(/(^|;)\s*(left|width|bottom)\s*:/);
    expect(cssVar('left')).toBe(`${geometry.left}px`);
    expect(geometry.left).toBe(20 + 80 - 38); // offset + thumb / 2 - width / 2
    expect(cssVar('width')).toBe('76px');

    expect(container().getAttribute(SCRUBBER_OVERFLOW_ATTR)).toBe('true');
    expect(grid.scrollingContainer.getAttribute(SCRUBBER_CLEARANCE_ATTR)).toBe('true');
  });

  it('follows native scrolling and dims the chevron at each end', async () => {
    const { grid, layout } = await mountScrubber();
    const scrollNatively = async (scrollLeft: number) => {
      grid.viewport.scrollLeft = scrollLeft;
      fireEvent.scroll(grid.viewport);
      await nextFrame();
    };
    expect(steps().map((step) => step.dataset.disabled)).toEqual(['true', undefined]);

    await scrollNatively(300);
    const middle = computeScrubberGeometry(expectedMetrics(layout, 300));
    expect(scrubber()!.getAttribute('aria-valuenow')).toBe('300');
    expect(scrubber()!.getAttribute('aria-valuetext')).toBe('50% horizontally scrolled');
    expect(cssVar('left')).toBe(`${middle.left}px`);
    expect(middle.left).toBeCloseTo(middle.startLeft + middle.travel / 2, 9);
    expect(steps().map((step) => step.dataset.disabled)).toEqual([undefined, undefined]);

    await scrollNatively(600);
    const end = computeScrubberGeometry(expectedMetrics(layout, 600));
    expect(scrubber()!.getAttribute('aria-valuenow')).toBe('600');
    expect(cssVar('left')).toBe(`${end.left}px`);
    expect(end.left).toBeCloseTo(end.endLeft, 9);
    expect(steps().map((step) => step.dataset.disabled)).toEqual([undefined, 'true']);
  });

  it('scrolls the native viewport from the keyboard and leaves other keys alone', async () => {
    const { grid } = await mountScrubber();
    const element = scrubber()!;
    const press = (key: string) => fireEvent.keyDown(element, { key });

    // fireEvent returns false when the handler called preventDefault.
    expect(press('ArrowRight')).toBe(false);
    expect(grid.viewport.scrollLeft).toBe(40);
    expect(press('ArrowRight')).toBe(false);
    expect(grid.viewport.scrollLeft).toBe(80);
    expect(press('ArrowLeft')).toBe(false);
    expect(grid.viewport.scrollLeft).toBe(40);
    expect(press('PageDown')).toBe(false);
    expect(grid.viewport.scrollLeft).toBe(40 + 320); // round(400 * 0.8)
    expect(press('PageUp')).toBe(false);
    expect(grid.viewport.scrollLeft).toBe(40);
    expect(press('End')).toBe(false);
    expect(grid.viewport.scrollLeft).toBe(600);
    expect(press('ArrowRight')).toBe(false);
    expect(grid.viewport.scrollLeft).toBe(600);
    expect(press('Home')).toBe(false);
    expect(grid.viewport.scrollLeft).toBe(0);

    expect(press('Tab')).toBe(true);
    expect(press('Enter')).toBe(true);
    expect(grid.viewport.scrollLeft).toBe(0);
  });

  it('scrolls only while dragging, relative to the press', async () => {
    const { grid, layout } = await mountScrubber();
    const element = scrubber()!;
    const { travel } = computeScrubberGeometry(expectedMetrics(layout));

    // A press and release without movement never scrolls.
    expect(fireEvent.pointerDown(element, { button: 0, pointerId: 1, clientX: 100 })).toBe(false);
    expect(element.dataset.dragging).toBe('true');
    expect(grid.viewport.scrollLeft).toBe(0);
    expect(fireEvent.pointerUp(element, { button: 0, pointerId: 1, clientX: 100 })).toBe(true);
    expect(element.dataset.dragging).toBeUndefined();
    expect(grid.viewport.scrollLeft).toBe(0);

    // A 24px drag scrolls 24 * max / travel.
    fireEvent.pointerDown(element, { button: 0, pointerId: 2, clientX: 100 });
    expect(fireEvent.pointerMove(element, { button: 0, pointerId: 2, clientX: 124 })).toBe(false);
    expect(grid.viewport.scrollLeft).toBeCloseTo((24 * 600) / travel, 9);
    fireEvent.pointerUp(element, { button: 0, pointerId: 2, clientX: 124 });

    // Clamped at the end.
    grid.viewport.scrollLeft = 0;
    fireEvent.pointerDown(element, { button: 0, pointerId: 3, clientX: 100 });
    fireEvent.pointerMove(element, { button: 0, pointerId: 3, clientX: 5000 });
    expect(grid.viewport.scrollLeft).toBe(600);
    fireEvent.pointerUp(element, { button: 0, pointerId: 3, clientX: 5000 });

    // The secondary button never starts a drag.
    grid.viewport.scrollLeft = 0;
    expect(fireEvent.pointerDown(element, { button: 2, pointerId: 4, clientX: 100 })).toBe(true);
    expect(element.dataset.dragging).toBeUndefined();
    fireEvent.pointerMove(element, { button: 2, pointerId: 4, clientX: 300 });
    expect(grid.viewport.scrollLeft).toBe(0);

    // Another pointer cannot move a drag, and losing capture ends it.
    fireEvent.pointerDown(element, { button: 0, pointerId: 5, clientX: 100 });
    fireEvent.pointerMove(element, { button: 0, pointerId: 6, clientX: 300 });
    expect(grid.viewport.scrollLeft).toBe(0);
    fireEvent.lostPointerCapture(element, { pointerId: 5 });
    expect(element.dataset.dragging).toBeUndefined();
    fireEvent.pointerMove(element, { button: 0, pointerId: 5, clientX: 300 });
    expect(grid.viewport.scrollLeft).toBe(0);
  });

  it('clears pinned-bottom rows by their measured height', async () => {
    const layout = defaultLayout();
    layout.pinnedBottom.height = 64;
    const grid = buildGrid(layout, { pinnedRows: true });
    await mountScrubber({ layout, grid });

    expect(scrubber()!.dataset.pinnedBottom).toBe('true');
    expect(cssVar('measured-pinned-bottom-offset')).toBe('64px');

    grid.pinnedBottom.classList.add('ag-hidden');
    layout.pinnedBottom.height = 0;
    fireEvent(window, new Event('resize'));
    await nextFrame();
    expect(scrubber()!.dataset.pinnedBottom).toBeUndefined();
    expect(cssVar('measured-pinned-bottom-offset')).toBe('0px');
  });

  it('publishes the space below the grid body and the native scrollbar height', async () => {
    const layout = defaultLayout();
    layout.root.height = 239; // body bottom 260; padding-box bottom 20 + 1 + 300 = 321
    layout.hScroll.height = 0;
    await mountScrubber({ layout });

    expect(cssVar('measured-bottom-inset')).toBe('61px');
    expect(cssVar('measured-scrollbar-size')).toBe('16px');

    layout.hScroll.height = 12;
    fireEvent(window, new Event('resize'));
    await nextFrame();
    expect(cssVar('measured-scrollbar-size')).toBe('12px');
  });

  it('stays hidden in a right-to-left grid', async () => {
    const layout = defaultLayout();
    await mountScrubber({ layout, grid: buildGrid(layout, { direction: 'ag-rtl' }) });

    expect(scrubber()).toBeNull();
    expect(container().hasAttribute(SCRUBBER_OVERFLOW_ATTR)).toBe(false);
  });

  it('connects once AG Grid renders its body, then stops observing, and reconnects to a rebuilt body', async () => {
    const observe = vi.spyOn(MutationObserver.prototype, 'observe');
    const disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect');
    const layout = defaultLayout();
    await mountScrubber({ layout, grid: null });

    expect(scrubber()).toBeNull();
    expect(observe).toHaveBeenCalledTimes(1);
    expect(observe.mock.calls[0][0]).toBe(container());
    expect(disconnect).not.toHaveBeenCalled();

    const first = buildGrid(layout);
    const host = document.querySelector<HTMLElement>('[data-testid="grid-host"]')!;
    await act(async () => {
      host.appendChild(first.host);
    });
    expect(disconnect).toHaveBeenCalledTimes(1);
    await nextFrame();
    expect(scrubber()!.getAttribute('aria-controls')).toBe(first.gridViewport.id);

    // AG Grid rebuilt its body: the old viewport is gone, the next measurement finds the new one.
    const second = buildGrid(layout);
    first.host.replaceWith(second.host);
    fireEvent(window, new Event('resize'));
    await nextFrame();
    await nextFrame();
    expect(first.gridViewport.hasAttribute('id')).toBe(false);
    expect(first.scrollingContainer.hasAttribute(SCRUBBER_CLEARANCE_ATTR)).toBe(false);
    expect(scrubber()!.getAttribute('aria-controls')).toBe(second.gridViewport.id);
    expect(second.scrollingContainer.getAttribute(SCRUBBER_CLEARANCE_ATTR)).toBe('true');
    expect(observe).toHaveBeenCalledTimes(1);
  });

  it('keeps an id the grid viewport already has', async () => {
    const layout = defaultLayout();
    const grid = buildGrid(layout);
    grid.gridViewport.id = 'consumer-grid-viewport';
    const { unmount } = await mountScrubber({ layout, grid });

    expect(scrubber()!.getAttribute('aria-controls')).toBe('consumer-grid-viewport');
    unmount();
    expect(grid.gridViewport.id).toBe('consumer-grid-viewport');
  });

  it('cleans up observers, listeners, attributes and the pending frame on unmount', async () => {
    const errors = vi.spyOn(console, 'error');
    const observers: SpyResizeObserver[] = [];
    class SpyResizeObserver {
      readonly observed: Element[] = [];
      readonly observe = vi.fn((element: Element) => {
        this.observed.push(element);
      });
      readonly unobserve = vi.fn();
      readonly disconnect = vi.fn();
      constructor(readonly callback: ResizeObserverCallback) {
        observers.push(this);
      }
    }
    vi.stubGlobal('ResizeObserver', SpyResizeObserver);

    const { grid, unmount } = await mountScrubber();
    const host = container();
    expect(scrubber()).not.toBeNull();
    expect(observers).toHaveLength(1);
    expect(observers[0].observed).toEqual([host, grid.root, grid.hScroll, grid.viewport, grid.scrollContainer, grid.pinnedBottom]);

    // A resize notification schedules a measurement like any other event.
    act(() => observers[0].callback([], observers[0] as unknown as ResizeObserver));
    expect(vi.getTimerCount()).toBe(1);
    await nextFrame();

    const viewportRemove = vi.spyOn(grid.viewport, 'removeEventListener');
    const windowRemove = vi.spyOn(window, 'removeEventListener');
    const cancel = vi.spyOn(globalThis, 'cancelAnimationFrame');
    fireEvent.scroll(grid.viewport); // leaves a frame pending
    expect(vi.getTimerCount()).toBe(1);

    unmount();

    expect(cancel).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(observers[0].disconnect).toHaveBeenCalled();
    expect(viewportRemove).toHaveBeenCalledWith('scroll', expect.any(Function));
    expect(windowRemove).toHaveBeenCalledWith('resize', expect.any(Function));
    expect(host.hasAttribute(SCRUBBER_OVERFLOW_ATTR)).toBe(false);
    expect(grid.scrollingContainer.hasAttribute(SCRUBBER_CLEARANCE_ATTR)).toBe(false);
    expect(grid.gridViewport.hasAttribute('id')).toBe(false);
    expect(errors).not.toHaveBeenCalled();
  });

  it('applies a custom label and value text', async () => {
    const { grid } = await mountScrubber({
      ariaLabel: 'Desplazar la tabla horizontalmente',
      ariaValueText: (percent) => `${percent} % desplazado`,
    });
    expect(scrubber()!.getAttribute('aria-label')).toBe('Desplazar la tabla horizontalmente');
    expect(scrubber()!.getAttribute('aria-valuetext')).toBe('0 % desplazado');

    grid.viewport.scrollLeft = 150;
    fireEvent.scroll(grid.viewport);
    await nextFrame();
    expect(scrubber()!.getAttribute('aria-valuetext')).toBe('25 % desplazado');
  });
});
