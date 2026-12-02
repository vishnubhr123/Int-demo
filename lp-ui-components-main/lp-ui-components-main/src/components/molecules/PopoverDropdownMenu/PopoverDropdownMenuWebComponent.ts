import React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { PopoverDropdownMenu } from './PopoverDropdownMenu';
import type { PopoverDropdownMenuEntry, PopoverDropdownMenuProps } from './types';

/**
 * `<lp-popover-dropdown-menu>` – Web Component wrapper for PopoverDropdownMenu.
 *
 * Menu entries are set via the `items` JS property. Selection is surfaced both
 * as a `select` CustomEvent (`e.detail.itemId`) and via the `onSelect` JS setter.
 *
 * NOTE: the `portal` prop is intentionally NOT exposed here. A body-level portal
 * escapes the shadow root where this component's `<style>` block lives, so the
 * menu would render unstyled. The wrapper always uses the inline (non-portal)
 * surface, which keeps the styles inside the shadow root.
 *
 * @example
 * ```html
 * <lp-popover-dropdown-menu aria-label="Row actions"></lp-popover-dropdown-menu>
 * <script>
 *   const el = document.querySelector('lp-popover-dropdown-menu');
 *   el.items = [
 *     { id: 'edit', label: 'Edit', icon: 'pen-to-square' },
 *     { type: 'separator' },
 *     { id: 'delete', label: 'Delete', icon: 'trash-can', destructive: true },
 *   ];
 *   el.addEventListener('select', (e) => console.log(e.detail.itemId));
 * </script>
 * ```
 *
 * @since 0.16.0
 */
export class LPPopoverDropdownMenuElement extends HTMLElement {
  private _root: Root | null = null;
  private _mounted = false;
  private _items: PopoverDropdownMenuEntry[] = [];
  private _onSelect?: (itemId: string) => void;

  static get observedAttributes() {
    return [
      'trigger-type',
      'trigger-label',
      'aria-label',
      'align',
      'disabled',
      'item-height',
      'trigger-height',
      'class-name',
    ];
  }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }

  connectedCallback() {
    this._mounted = true;
    const container = document.createElement('div');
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

  /** Set menu items (and separators) programmatically. */
  set items(v: PopoverDropdownMenuEntry[]) {
    this._items = v;
    this._render();
  }
  get items(): PopoverDropdownMenuEntry[] {
    return this._items;
  }

  /** Set the selection handler from JS. */
  set onSelect(fn: (itemId: string) => void) {
    this._onSelect = fn;
    this._render();
  }

  private _bool(name: string): boolean {
    const v = this.getAttribute(name);
    return v === '' || v === 'true';
  }

  private _render() {
    if (!this._root || !this._mounted) return;

    const itemHeightAttr = this.getAttribute('item-height');
    const triggerHeightAttr = this.getAttribute('trigger-height');

    const props: PopoverDropdownMenuProps = {
      items: this._items,
      triggerType: (this.getAttribute('trigger-type') as PopoverDropdownMenuProps['triggerType']) ?? undefined,
      triggerLabel: this.getAttribute('trigger-label') ?? undefined,
      ariaLabel: this.getAttribute('aria-label') ?? undefined,
      align: (this.getAttribute('align') as PopoverDropdownMenuProps['align']) ?? undefined,
      disabled: this._bool('disabled'),
      itemHeight: itemHeightAttr != null ? Number(itemHeightAttr) : undefined,
      triggerHeight: triggerHeightAttr != null ? Number(triggerHeightAttr) : undefined,
      className: this.getAttribute('class-name') ?? undefined,
      onSelect: (itemId: string) => {
        this.dispatchEvent(
          new CustomEvent('select', { detail: { itemId }, bubbles: true, composed: true }),
        );
        this._onSelect?.(itemId);
      },
    };

    this._root.render(React.createElement(PopoverDropdownMenu, props));
  }
}

/**
 * Register the `<lp-popover-dropdown-menu>` custom element.
 */
export function registerPopoverDropdownMenuElement(tagName = 'lp-popover-dropdown-menu') {
  if (!customElements.get(tagName)) {
    customElements.define(tagName, LPPopoverDropdownMenuElement);
  }
}
