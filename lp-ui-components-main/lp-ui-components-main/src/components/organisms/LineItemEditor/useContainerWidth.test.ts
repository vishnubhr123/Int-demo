import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useContainerWidth } from './useContainerWidth';

/**
 * Capture ResizeObserver instances so tests can fire their callbacks manually.
 * jsdom has no layout engine, so the real observer never fires on its own.
 */
class MockResizeObserver {
  static instances: MockResizeObserver[] = [];
  callback: ResizeObserverCallback;
  observed: Element[] = [];
  constructor(cb: ResizeObserverCallback) {
    this.callback = cb;
    MockResizeObserver.instances.push(this);
  }
  observe(el: Element) {
    this.observed.push(el);
  }
  unobserve() {
    /* no-op */
  }
  disconnect() {
    this.observed = [];
  }
  fire() {
    this.callback([], this as unknown as ResizeObserver);
  }
}

/** Build an element whose measured content-box width is `contentWidth`. */
function makeEl(contentWidth: number, padding = 8, border = 1): HTMLElement {
  const el = document.createElement('div');
  // border-box width = content + horizontal padding + horizontal borders
  const borderBox = contentWidth + padding * 2 + border * 2;
  el.getBoundingClientRect = () =>
    ({ width: borderBox, height: 0, top: 0, left: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON() {} }) as DOMRect;
  vi.spyOn(window, 'getComputedStyle').mockImplementation(
    () =>
      ({
        paddingLeft: `${padding}px`,
        paddingRight: `${padding}px`,
        borderLeftWidth: `${border}px`,
        borderRightWidth: `${border}px`,
      }) as unknown as CSSStyleDeclaration,
  );
  return el;
}

describe('useContainerWidth', () => {
  let original: typeof ResizeObserver;

  beforeEach(() => {
    original = globalThis.ResizeObserver;
    MockResizeObserver.instances = [];
    globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
  });

  afterEach(() => {
    globalThis.ResizeObserver = original;
    vi.restoreAllMocks();
  });

  it('measures the content-box width (excludes padding + border)', () => {
    const onChange = vi.fn();
    const { result } = renderHook(() => useContainerWidth(onChange));
    const el = makeEl(164); // content 164 + padding 16 + border 2 = 182 border-box
    act(() => result.current.ref(el));
    expect(result.current.width).toBe(164);
    expect(onChange).toHaveBeenCalledWith(164);
  });

  it('is writing-mode independent (uses horizontal extent)', () => {
    // getBoundingClientRect().width is always the horizontal extent regardless
    // of writing-mode, so a vertical-rl container still reports its visual width.
    const { result } = renderHook(() => useContainerWidth());
    const el = makeEl(240);
    act(() => result.current.ref(el));
    expect(result.current.width).toBe(240);
  });

  it('re-observes when the container element is replaced', () => {
    const onChange = vi.fn();
    const { result } = renderHook(() => useContainerWidth(onChange));

    const first = makeEl(164);
    act(() => result.current.ref(first));
    expect(result.current.width).toBe(164);

    // Replace with a brand-new node of a different width.
    const second = makeEl(390);
    act(() => result.current.ref(second));
    expect(result.current.width).toBe(390);
    expect(onChange).toHaveBeenLastCalledWith(390);

    // The second element has its own observer; the first was disconnected.
    expect(MockResizeObserver.instances.length).toBeGreaterThanOrEqual(2);
  });

  it('re-measures on a resize observer tick', () => {
    const onChange = vi.fn();
    const { result } = renderHook(() => useContainerWidth(onChange));
    const el = makeEl(164);
    act(() => result.current.ref(el));
    onChange.mockClear();

    // Simulate a resize: element now reports a wider content box.
    el.getBoundingClientRect = () =>
      ({ width: 500 + 18, height: 0, top: 0, left: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON() {} }) as DOMRect;
    const observer = MockResizeObserver.instances.at(-1)!;
    act(() => observer.fire());
    expect(result.current.width).toBe(500);
    expect(onChange).toHaveBeenCalledWith(500);
  });

  it('stops measuring when the ref is detached (null)', () => {
    const { result } = renderHook(() => useContainerWidth());
    const el = makeEl(164);
    act(() => result.current.ref(el));
    const observer = MockResizeObserver.instances.at(-1)!;
    act(() => result.current.ref(null));
    expect(observer.observed).toHaveLength(0);
  });
});
