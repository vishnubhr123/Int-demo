/**
 * Style injection utilities for lp-ui-components.
 *
 * ## Architecture Decision
 *
 * This library uses **inline `<style>` blocks rendered as React children** as the
 * primary styling mechanism. This approach was chosen because:
 *
 * 1. **Shadow DOM compatibility** — Web Component wrappers render React inside
 *    shadow roots. Styles in `document.head` don't penetrate shadow boundaries.
 *    Inline `<style>` blocks render *inside* the shadow root alongside component
 *    elements, so they always apply.
 *
 * 2. **No FOUC** — The style element is committed to the DOM in the same React
 *    render pass as the component elements. The browser sees both simultaneously.
 *
 * 3. **Self-contained** — Each component bundles its own CSS. No external
 *    stylesheet imports, no build-tool CSS extraction needed.
 *
 * ## Duplicate `<style>` Nodes
 *
 * In light DOM, rendering 10 Buttons produces 10 identical `<style>` blocks.
 * This is acceptable because:
 * - Each block is typically < 2KB (gzipped < 500 bytes)
 * - Browsers deduplicate identical CSS rules internally (CSSOM optimization)
 * - The DOM overhead is negligible compared to the component's own elements
 * - No visual or functional impact — identical rules produce identical styles
 *
 * In Shadow DOM, each shadow root correctly gets its own copy (required by spec).
 *
 * ## When to Use `injectStylesIntoShadow`
 *
 * Use this only if you're building a custom integration that renders LP components
 * into a shadow root *without* using our standard Web Component wrappers, and you
 * want to pre-inject styles before React mounts for an even faster first paint.
 *
 * @since 0.7.0
 */

/**
 * Registry tracking which style IDs have been injected into each root.
 */
const injectedMap = new WeakMap<Node, Set<string>>();

/**
 * Injects styles into a specific Shadow DOM root (deduplicating by styleId).
 *
 * Call in your Web Component's `connectedCallback` if you want styles ready
 * before React mounts. Our standard Web Component wrappers don't need this
 * because the React-rendered `<style>` block handles it.
 *
 * @param shadowRoot - The shadow root to inject into
 * @param styleId - Unique identifier for this component's styles
 * @param css - The CSS string to inject
 *
 * @since 0.7.0
 */
export function injectStylesIntoShadow(shadowRoot: ShadowRoot, styleId: string, css: string): void {
  let registry = injectedMap.get(shadowRoot);
  if (!registry) {
    registry = new Set();
    injectedMap.set(shadowRoot, registry);
  }
  if (registry.has(styleId)) return;

  const style = document.createElement('style');
  style.dataset.lpStyle = styleId;
  style.textContent = css;
  shadowRoot.appendChild(style);
  registry.add(styleId);
}
