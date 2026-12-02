import { useLayoutEffect, type RefObject } from 'react';

/**
 * Injects a component's inline CSS once per document (or once per shadow root).
 *
 * Grid cell editors render once per cell, so emitting a `<style>` element from
 * every instance would put hundreds of identical blocks on the page. This hook
 * keeps the CSS inline in the component source (no external stylesheet, no host
 * import) while de-duplicating the injected element by `id`.
 *
 * The target is resolved from the element's own root node, so the same call works
 * in the light DOM (React consumers) and inside a shadow root (web components).
 * It runs in a layout effect so the rules exist before first paint.
 *
 * @param ref - Ref to an element rendered by the component (used to find the root node).
 * @param id - Stable id for the style block; identical ids are injected only once per root.
 * @param css - The CSS text to inject.
 * @since 0.2.32
 */
export function useInjectStyles(
  ref: RefObject<HTMLElement | null>,
  id: string,
  css: string,
): void {
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const root = node.getRootNode();
    const host: ParentNode = root instanceof ShadowRoot ? root : document.head;
    if (host.querySelector(`style[data-lp-style="${id}"]`)) return;
    const style = document.createElement('style');
    style.dataset.lpStyle = id;
    style.textContent = css;
    host.appendChild(style);
  }, [ref, id, css]);
}
