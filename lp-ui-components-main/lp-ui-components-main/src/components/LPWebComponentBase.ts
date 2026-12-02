import { createRoot, Root } from 'react-dom/client';

/**
 * Shared base class for all `lp-*` Web Component wrappers.
 *
 * Owns the identical Shadow-DOM lifecycle that every wrapper needs:
 * - opens a shadow root in the constructor,
 * - mounts a React root into a container element on connect,
 * - unmounts and clears the root on disconnect,
 * - re-renders on any observed attribute change.
 *
 * Subclasses implement {@link _render} (the per-component React tree) and may
 * override {@link _containerTag} when the host element needs a block container
 * (e.g. Modal/Drawer use `div`; most controls use the default `span`).
 *
 * This removes the copy-pasted lifecycle boilerplate that previously lived in
 * every `*WebComponent.ts` file.
 *
 * @since 0.3.0
 */
export abstract class LPWebComponentBase extends HTMLElement {
  /** React root mounted inside the shadow root. `null` until connected. */
  protected _root: Root | null = null;

  /** True while the element is connected to the DOM. */
  protected _mounted = false;

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }

  /**
   * Tag name of the container element the React root mounts into.
   * Defaults to `'span'`; override to `'div'` for block-level components.
   */
  protected get _containerTag(): string {
    return 'span';
  }

  connectedCallback() {
    this._mounted = true;
    const container = document.createElement(this._containerTag);
    this.shadowRoot!.appendChild(container);
    this._root = createRoot(container);
    this._render();
  }

  disconnectedCallback() {
    this._mounted = false;
    if (this._root) {
      this._root.unmount();
      this._root = null;
    }
  }

  attributeChangedCallback() {
    this._render();
  }

  /** Render the component's React tree into {@link _root}. */
  protected abstract _render(): void;
}
