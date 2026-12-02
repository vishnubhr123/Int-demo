import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  DEFAULT_SCROLLBAR_SIZE,
  EMPTY_SCRUBBER_METRICS,
  SCRUBBER_EDGE_INSET,
  SCRUBBER_KEYBOARD_STEP,
  SCRUBBER_WIDTH,
  clamp,
  computeScrubberGeometry,
  defaultScrubberValueText,
  dragScrollTarget,
  hasHorizontalOverflow,
  keyboardScrollTarget,
  scrubberEdgeState,
  scrubberMetricsEqual,
  scrubberScrollRatio,
  type ScrubberDrag,
  type ScrubberMetrics,
} from './geometry';

const PROPERTY_RUNS = { numRuns: 200 };

/** Metrics with `maxScrollLeft` derived from the widths, as the DOM reader does. */
function metrics(partial: Partial<ScrubberMetrics> & Pick<ScrubberMetrics, 'clientWidth' | 'scrollWidth'>): ScrubberMetrics {
  const maxScrollLeft = Math.max(0, partial.scrollWidth - partial.clientWidth);
  return {
    ...EMPTY_SCRUBBER_METRICS,
    maxScrollLeft,
    ...partial,
  };
}

/** Thumb width the native scrollbar would have. */
const thumbOf = (m: ScrubberMetrics) => (m.clientWidth * m.clientWidth) / m.scrollWidth;

describe('scrubber constants and empty metrics', () => {
  it('matches the design-system geometry', () => {
    expect(SCRUBBER_WIDTH).toBe(76);
    expect(SCRUBBER_EDGE_INSET).toBe(4);
    expect(SCRUBBER_KEYBOARD_STEP).toBe(40);
    expect(DEFAULT_SCROLLBAR_SIZE).toBe(16);
    expect(hasHorizontalOverflow(EMPTY_SCRUBBER_METRICS)).toBe(false);
    expect(Object.isFrozen(EMPTY_SCRUBBER_METRICS)).toBe(true);
  });

  it('compares every field', () => {
    const base = metrics({ clientWidth: 300, scrollWidth: 900, scrollLeft: 10 });
    expect(scrubberMetricsEqual(base, { ...base })).toBe(true);
    for (const key of Object.keys(base) as (keyof ScrubberMetrics)[]) {
      expect(scrubberMetricsEqual(base, { ...base, [key]: base[key] + 1 })).toBe(false);
    }
  });

  it('clamps, returning the maximum when the range is inverted', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-5, 0, 10)).toBe(0);
    expect(clamp(15, 0, 10)).toBe(10);
    expect(clamp(5, 10, 0)).toBe(0);
  });
});

describe('computeScrubberGeometry', () => {
  it('is 76px wide, narrower only when the viewport cannot fit it, and 0 for tiny viewports', () => {
    expect(computeScrubberGeometry(metrics({ clientWidth: 390, scrollWidth: 900 })).width).toBe(76);
    expect(computeScrubberGeometry(metrics({ clientWidth: 84, scrollWidth: 900 })).width).toBe(76);
    expect(computeScrubberGeometry(metrics({ clientWidth: 60, scrollWidth: 900 })).width).toBe(52);
    expect(computeScrubberGeometry(metrics({ clientWidth: 8, scrollWidth: 900 })).width).toBe(0);
    expect(computeScrubberGeometry(metrics({ clientWidth: 5, scrollWidth: 900 })).width).toBe(0);
    expect(computeScrubberGeometry(metrics({ clientWidth: 0, scrollWidth: 0 })).width).toBe(0);
  });

  it('centers over the native thumb position at the start and at the end', () => {
    const m = metrics({ clientWidth: 346, scrollWidth: 552, viewportOffsetLeft: 12 });
    const thumb = thumbOf(m);
    const { startLeft, endLeft, width } = computeScrubberGeometry(m);

    expect(startLeft + width / 2).toBeCloseTo(12 + thumb / 2, 9);
    expect(endLeft + width / 2).toBeCloseTo(12 + 346 - thumb / 2, 9);
  });

  it('keeps 4px inside the viewport when the thumb would be narrower than the scrubber', () => {
    const m = metrics({ clientWidth: 390, scrollWidth: 3900, viewportOffsetLeft: 20 });
    const { startLeft, endLeft } = computeScrubberGeometry(m);

    expect(startLeft).toBe(20 + 4);
    expect(endLeft).toBe(20 + 390 - 4 - 76);
  });

  it('never travels less than 1px', () => {
    // 60px viewport: the 52px scrubber fills it between the insets, so start === end.
    const narrow = computeScrubberGeometry(metrics({ clientWidth: 60, scrollWidth: 600 }));
    expect(narrow.startLeft).toBe(narrow.endLeft);
    expect(narrow.travel).toBe(1);

    const wide = computeScrubberGeometry(metrics({ clientWidth: 390, scrollWidth: 3900 }));
    expect(wide.travel).toBe(wide.endLeft - wide.startLeft);
  });

  it('moves linearly with the scroll offset: start, middle, end', () => {
    const base = metrics({ clientWidth: 390, scrollWidth: 790 });
    const max = base.maxScrollLeft;
    const at = (scrollLeft: number) => computeScrubberGeometry({ ...base, scrollLeft });
    const { startLeft, endLeft, travel } = at(0);

    expect(scrubberScrollRatio({ ...base, scrollLeft: 0 })).toBe(0);
    expect(scrubberScrollRatio({ ...base, scrollLeft: max / 2 })).toBe(0.5);
    expect(scrubberScrollRatio({ ...base, scrollLeft: max })).toBe(1);
    expect(at(0).left).toBe(startLeft);
    expect(at(max / 2).left).toBeCloseTo(startLeft + travel / 2, 9);
    expect(at(max).left).toBeCloseTo(endLeft, 9);
  });

  it('reads a ratio of 0 when nothing overflows', () => {
    expect(scrubberScrollRatio(metrics({ clientWidth: 400, scrollWidth: 400 }))).toBe(0);
  });

  // Feature: datagrid-horizontal-scroll, Property 1: the scrubber stays inside the viewport insets and never moves backwards as the scroll offset grows
  it('P1: left stays within the insets and is monotonic in scrollLeft', () => {
    // Domain: integer DOM widths (clientWidth / scrollWidth are integers in browsers), a viewport
    // wide enough for the full 76px scrubber plus 1px of travel, and a visible overflow (>= 2px).
    fc.assert(
      fc.property(
        fc.integer({ min: 85, max: 3000 }),
        fc.integer({ min: 2, max: 30_000 }),
        fc.double({ min: 0, max: 600, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (clientWidth, overflow, viewportOffsetLeft, a, b) => {
          const base = metrics({ clientWidth, scrollWidth: clientWidth + overflow, viewportOffsetLeft });
          const lower = Math.min(a, b) * base.maxScrollLeft;
          const upper = Math.max(a, b) * base.maxScrollLeft;
          const low = computeScrubberGeometry({ ...base, scrollLeft: lower });
          const high = computeScrubberGeometry({ ...base, scrollLeft: upper });
          const minimumLeft = viewportOffsetLeft + SCRUBBER_EDGE_INSET;
          const maximumLeft = viewportOffsetLeft + clientWidth - SCRUBBER_EDGE_INSET - low.width;
          const epsilon = 1e-9 * Math.max(1, maximumLeft);

          for (const { left } of [low, high]) {
            expect(left).toBeGreaterThanOrEqual(minimumLeft - epsilon);
            expect(left).toBeLessThanOrEqual(maximumLeft + epsilon);
          }
          expect(high.left).toBeGreaterThanOrEqual(low.left);
        },
      ),
      PROPERTY_RUNS,
    );
  });
});

describe('visibility and edge state', () => {
  it('shows only when the overflow is greater than 1px', () => {
    expect(hasHorizontalOverflow(metrics({ clientWidth: 400, scrollWidth: 401 }))).toBe(false);
    expect(hasHorizontalOverflow(metrics({ clientWidth: 400, scrollWidth: 401.01 }))).toBe(true);
    expect(hasHorizontalOverflow(metrics({ clientWidth: 400, scrollWidth: 300 }))).toBe(false);
  });

  it('treats offsets within 0.5px of either end as that end', () => {
    const base = metrics({ clientWidth: 400, scrollWidth: 600 });
    expect(scrubberEdgeState({ ...base, scrollLeft: 0 })).toEqual({ atStart: true, atEnd: false });
    expect(scrubberEdgeState({ ...base, scrollLeft: 0.5 }).atStart).toBe(true);
    expect(scrubberEdgeState({ ...base, scrollLeft: 0.51 }).atStart).toBe(false);
    expect(scrubberEdgeState({ ...base, scrollLeft: 199.5 }).atEnd).toBe(true);
    expect(scrubberEdgeState({ ...base, scrollLeft: 199.49 }).atEnd).toBe(false);
    expect(scrubberEdgeState({ ...base, scrollLeft: 200 })).toEqual({ atStart: false, atEnd: true });
  });
});

describe('keyboardScrollTarget', () => {
  const base = metrics({ clientWidth: 390, scrollWidth: 890, scrollLeft: 100 });

  it('steps 40px with the arrow keys', () => {
    expect(keyboardScrollTarget('ArrowLeft', base)).toBe(60);
    expect(keyboardScrollTarget('ArrowRight', base)).toBe(140);
  });

  it('pages by 80% of the visible width, never less than 40px', () => {
    // round(390 * 0.8) = 312
    expect(keyboardScrollTarget('PageDown', base)).toBe(412);
    expect(keyboardScrollTarget('PageUp', { ...base, scrollLeft: 400 })).toBe(88);
    const narrow = metrics({ clientWidth: 30, scrollWidth: 500, scrollLeft: 100 });
    expect(keyboardScrollTarget('PageDown', narrow)).toBe(140);
    expect(keyboardScrollTarget('PageUp', narrow)).toBe(60);
  });

  it('jumps to the ends with Home and End', () => {
    expect(keyboardScrollTarget('Home', base)).toBe(0);
    expect(keyboardScrollTarget('End', base)).toBe(500);
  });

  it('clamps to the scroll range', () => {
    expect(keyboardScrollTarget('ArrowLeft', { ...base, scrollLeft: 10 })).toBe(0);
    expect(keyboardScrollTarget('ArrowRight', { ...base, scrollLeft: 490 })).toBe(500);
    expect(keyboardScrollTarget('PageUp', base)).toBe(0);
    expect(keyboardScrollTarget('PageDown', { ...base, scrollLeft: 450 })).toBe(500);
  });

  it('returns null for keys it does not handle', () => {
    for (const key of ['Tab', 'Enter', ' ', 'ArrowUp', 'ArrowDown', 'Escape', 'a']) {
      expect(keyboardScrollTarget(key, base)).toBeNull();
    }
  });

  // Feature: datagrid-horizontal-scroll, Property 3: a key press never targets an offset outside the scroll range
  it('P3: the key target is always within [0, max]', () => {
    const handled = ['ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End'];
    fc.assert(
      fc.property(
        fc.oneof(fc.constantFrom(...handled), fc.string({ maxLength: 12 })),
        fc.integer({ min: 0, max: 4000 }),
        fc.integer({ min: 0, max: 40_000 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (key, clientWidth, scrollWidth, ratio) => {
          const m = metrics({ clientWidth, scrollWidth });
          const target = keyboardScrollTarget(key, { ...m, scrollLeft: ratio * m.maxScrollLeft });
          if (!handled.includes(key)) {
            expect(target).toBeNull();
            return;
          }
          expect(target).not.toBeNull();
          expect(target!).toBeGreaterThanOrEqual(0);
          expect(target!).toBeLessThanOrEqual(m.maxScrollLeft);
        },
      ),
      PROPERTY_RUNS,
    );
  });
});

describe('dragScrollTarget', () => {
  const drag: ScrubberDrag = { pointerId: 1, scrollLeft: 50, scrollPerPixel: 2.5, startClientX: 100 };

  it('scales the pointer movement by max / travel', () => {
    const m = metrics({ clientWidth: 390, scrollWidth: 1390 });
    const { travel } = computeScrubberGeometry(m);
    const start: ScrubberDrag = { pointerId: 1, scrollLeft: 0, scrollPerPixel: m.maxScrollLeft / travel, startClientX: 200 };

    expect(dragScrollTarget(start, 224, m.maxScrollLeft)).toBeCloseTo((24 * m.maxScrollLeft) / travel, 9);
    expect(dragScrollTarget(drag, 124, 1000)).toBe(110);
    expect(dragScrollTarget(drag, 90, 1000)).toBe(25);
  });

  it('clamps at both ends', () => {
    expect(dragScrollTarget(drag, 10_000, 1000)).toBe(1000);
    expect(dragScrollTarget(drag, -10_000, 1000)).toBe(0);
  });

  // Feature: datagrid-horizontal-scroll, Property 2: a press without movement never changes the scroll offset
  it('P2: a drag with no movement returns the starting offset exactly', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 4000 }),
        fc.integer({ min: 0, max: 40_000 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: -5000, max: 5000, noNaN: true }),
        (clientWidth, overflow, ratio, clientX) => {
          const m = metrics({ clientWidth, scrollWidth: clientWidth + overflow });
          const scrollLeft = ratio * m.maxScrollLeft;
          const { travel } = computeScrubberGeometry({ ...m, scrollLeft });
          const start: ScrubberDrag = {
            pointerId: 1,
            scrollLeft,
            scrollPerPixel: m.maxScrollLeft / travel,
            startClientX: clientX,
          };
          expect(dragScrollTarget(start, clientX, m.maxScrollLeft)).toBe(scrollLeft);
        },
      ),
      PROPERTY_RUNS,
    );
  });
});

describe('defaultScrubberValueText', () => {
  it('reads as the design-system value text', () => {
    expect(defaultScrubberValueText(0)).toBe('0% horizontally scrolled');
    expect(defaultScrubberValueText(42)).toBe('42% horizontally scrolled');
    expect(defaultScrubberValueText(100)).toBe('100% horizontally scrolled');
  });
});
