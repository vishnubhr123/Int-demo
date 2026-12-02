/**
 * useContainerWidth — observe an element's content-box width robustly.
 *
 * Measures the element's content-box width via `ResizeObserver` and reports it
 * (rounded to an integer px). It is deliberately resilient to the two edge cases
 * the Content Box Measurement reference exercises:
 *
 * 1. **Container replacement** — the observed node can be swapped out (a new DOM
 *    element mounted in its place). The hook re-observes whatever node the
 *    callback ref currently points at, so measurement follows the live element
 *    rather than a stale reference.
 * 2. **Writing mode** — under `writing-mode: vertical-*`, the inline axis is
 *    vertical, so the `ResizeObserver` entry's `contentBoxSize[0].inlineSize`
 *    would track height, not visual width. The hook reads the content-box width
 *    from `borderBoxSize`/`getBoundingClientRect` so the value always reflects
 *    the horizontal extent regardless of writing mode.
 *
 * @since 0.3.0
 */
import { useCallback, useEffect, useRef, useState } from 'react';

/** Return shape of {@link useContainerWidth}. */
export interface UseContainerWidthReturn {
  /** Attach to the element to measure. Safe to move between elements. */
  ref: (node: HTMLElement | null) => void;
  /** Latest measured content-box width in integer px; `null` before first measure. */
  width: number | null;
}

/**
 * Measure the content-box width of whatever element the returned `ref` is
 * attached to. Re-measures on resize and on element replacement.
 *
 * @param onChange optional callback invoked whenever the measured width changes.
 * @since 0.3.0
 */
export function useContainerWidth(
  onChange?: (width: number) => void,
): UseContainerWidthReturn {
  const [width, setWidth] = useState<number | null>(null);
  const nodeRef = useRef<HTMLElement | null>(null);
  const observerRef = useRef<ResizeObserver | null>(null);
  // Keep the latest onChange without re-subscribing the observer.
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  /** Read the content-box width of an element, writing-mode independent. */
  const measure = useCallback((node: HTMLElement) => {
    // getBoundingClientRect().width is the border-box visual width and is always
    // the horizontal extent, regardless of writing-mode. Subtract horizontal
    // borders + padding to get the content-box width.
    const rect = node.getBoundingClientRect();
    const cs = getComputedStyle(node);
    // Treat missing/invalid computed values as 0 (jsdom returns '' → NaN), so a
    // measurement never propagates NaN downstream.
    const px = (v: string): number => {
      const n = Number.parseFloat(v);
      return Number.isFinite(n) ? n : 0;
    };
    const horizontalChrome =
      px(cs.paddingLeft) +
      px(cs.paddingRight) +
      px(cs.borderLeftWidth) +
      px(cs.borderRightWidth);
    const rawWidth = Number.isFinite(rect.width) ? rect.width : 0;
    const contentWidth = Math.max(0, rawWidth - horizontalChrome);
    const rounded = Math.round(contentWidth);
    setWidth((prev) => {
      if (prev === rounded) return prev;
      onChangeRef.current?.(rounded);
      return rounded;
    });
  }, []);

  /** Begin observing a node (replacing any prior observation). */
  const observe = useCallback(
    (node: HTMLElement) => {
      observerRef.current?.disconnect();
      const observer = new ResizeObserver(() => measure(node));
      observer.observe(node);
      observerRef.current = observer;
      // Measure immediately so the first value does not wait for a resize tick.
      measure(node);
    },
    [measure],
  );

  // Callback ref: re-observe whenever the attached element changes (including
  // replacement with a brand-new node).
  const ref = useCallback(
    (node: HTMLElement | null) => {
      if (node === nodeRef.current) return;
      nodeRef.current = node;
      if (!node) {
        observerRef.current?.disconnect();
        observerRef.current = null;
        return;
      }
      observe(node);
    },
    [observe],
  );

  // Disconnect on unmount.
  useEffect(() => {
    return () => {
      observerRef.current?.disconnect();
      observerRef.current = null;
    };
  }, []);

  return { ref, width };
}
