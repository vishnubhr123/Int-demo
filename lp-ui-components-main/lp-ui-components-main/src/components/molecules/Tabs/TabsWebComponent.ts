import React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { Tabs } from './Tabs';
import type { TabsProps, TabItem } from './types';

/**
 * `<lp-tabs>` – Web Component wrapper for the Tabs component.
 *
 * @example
 * ```html
 * <lp-tabs aria-label="Invoice sections"></lp-tabs>
 * <script>
 *   const tabs = document.querySelector('lp-tabs');
 *   tabs.items = [
 *     { key: 'invoices', label: 'Invoices' },
 *     { key: 'approvals', label: 'Approvals' },
 *   ];
 *   tabs.activeKey = 'invoices';
 *   tabs.addEventListener('tab-change', (e) => console.log(e.detail.key));
 * </script>
 * ```
 *
 * @since 0.3.0
 */
export class LPTabsElement extends HTMLElement {
  private _root: Root | null = null;
  private _mounted = false;
  private _items: TabItem[] = [];
  private _activeKey = '';
  private _onChange?: (key: string) => void;

  static get observedAttributes() {
    return ['active-key', 'variant', 'aria-label', 'class-name'];
  }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }

  connectedCallback() {
    this._mounted = true;
    const container = document.createElement('div');
    container.style.width = '100%';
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

  /** Set tab items programmatically. */
  set items(items: TabItem[]) {
    this._items = items;
    this._render();
  }

  get items(): TabItem[] {
    return this._items;
  }

  /** Get/set active tab key. */
  set activeKey(key: string) {
    this._activeKey = key;
    this.setAttribute('active-key', key);
    this._render();
  }

  get activeKey(): string {
    return this._activeKey || this.getAttribute('active-key') || '';
  }

  /** Set change handler. */
  set onChange(fn: (key: string) => void) {
    this._onChange = fn;
    this._render();
  }

  private _render() {
    if (!this._root || !this._mounted) return;

    const props: TabsProps = {
      items: this._items,
      activeKey: this.getAttribute('active-key') || this._activeKey,
      variant: (this.getAttribute('variant') as TabsProps['variant']) || 'standard',
      ariaLabel: this.getAttribute('aria-label') ?? undefined,
      className: this.getAttribute('class-name') ?? undefined,
      onChange: (key: string) => {
        this._activeKey = key;
        this.setAttribute('active-key', key);
        this.dispatchEvent(new CustomEvent('tab-change', { detail: { key }, bubbles: true, composed: true }));
        this._onChange?.(key);
      },
    };

    this._root.render(React.createElement(Tabs, props));
  }
}

/**
 * Register the `<lp-tabs>` custom element.
 */
export function registerTabsElement(tagName = 'lp-tabs') {
  if (!customElements.get(tagName)) {
    customElements.define(tagName, LPTabsElement);
  }
}
