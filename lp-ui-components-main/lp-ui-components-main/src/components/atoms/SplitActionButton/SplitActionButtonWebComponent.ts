import React from 'react';
import { LPWebComponentBase } from '../../LPWebComponentBase';
import { SplitActionButton } from './SplitActionButton';
import type { SplitActionButtonProps, SplitActionEntry } from './types';

/**
 * `<lp-split-action-button>` — Web Component wrapper for SplitActionButton.
 *
 * Modeled on `<lp-button>`: scalar props map to attributes; menu items are set via
 * the `menuItems` JS property or a `menu-items` JSON attribute. A malformed
 * `menu-items` attribute throws a descriptive error (fail loud) rather than
 * silently rendering an empty menu.
 *
 * The underlying PopoverDropdownMenu runs in non-portal mode, so its surface and `<style>`
 * live inside this element's shadow root.
 *
 * @example
 * ```html
 * <lp-split-action-button
 *   variant="primary"
 *   primary-label="Submit and next invoice"
 *   menu-items='[{"id":"next","label":"Submit and next invoice (default)"},{"id":"list","label":"Submit and return to list"}]'
 * ></lp-split-action-button>
 * ```
 *
 * @since 0.3.0
 */
export class LPSplitActionButtonElement extends LPWebComponentBase {
  private _menuItems: SplitActionEntry[] = [];
  private _onPrimaryClick?: () => void;
  private _onMenuSelect?: (itemId: string) => void;

  static get observedAttributes() {
    return [
      'variant',
      'primary-label',
      'primary-icon',
      'menu-align',
      'menu-aria-label',
      'menu-items',
      'size',
      'disabled',
      'primary-disabled',
      'loading',
      'class-name',
    ];
  }

  /** Set menu items from JS (preferred over the JSON attribute). */
  set menuItems(items: SplitActionEntry[]) {
    this._menuItems = Array.isArray(items) ? items : [];
    this._render();
  }

  get menuItems(): SplitActionEntry[] {
    return this._menuItems;
  }

  /** Set the primary-click handler from JS. */
  set onPrimaryClick(fn: () => void) {
    this._onPrimaryClick = fn;
    this._render();
  }

  /** Set the menu-select handler from JS. */
  set onMenuSelect(fn: (itemId: string) => void) {
    this._onMenuSelect = fn;
    this._render();
  }

  /**
   * Resolves menu items: the JS property wins; otherwise parse the `menu-items`
   * JSON attribute. A malformed attribute throws (fail loud, per NFR-4).
   */
  private _resolveMenuItems(): SplitActionEntry[] {
    if (this._menuItems.length > 0) return this._menuItems;

    const raw = this.getAttribute('menu-items');
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        throw new TypeError('expected a JSON array');
      }
      return parsed as SplitActionEntry[];
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      throw new Error(
        `<lp-split-action-button>: invalid "menu-items" attribute — ${detail}. ` +
          `Provide a JSON array of items, or set the "menuItems" property.`,
      );
    }
  }

  protected _render() {
    if (!this._root || !this._mounted) return;

    const props: SplitActionButtonProps = {
      primaryLabel: this.getAttribute('primary-label') ?? '',
      menuItems: this._resolveMenuItems(),
      primaryIcon: this.getAttribute('primary-icon') ?? undefined,
      variant: (this.getAttribute('variant') as SplitActionButtonProps['variant']) ?? 'primary',
      size: (this.getAttribute('size') as SplitActionButtonProps['size']) ?? undefined,
      menuAlign: (this.getAttribute('menu-align') as SplitActionButtonProps['menuAlign']) ?? undefined,
      menuAriaLabel: this.getAttribute('menu-aria-label') ?? undefined,
      disabled: this.getAttribute('disabled') === '' || this.getAttribute('disabled') === 'true',
      primaryDisabled:
        this.getAttribute('primary-disabled') === '' || this.getAttribute('primary-disabled') === 'true',
      loading: this.getAttribute('loading') === '' || this.getAttribute('loading') === 'true',
      className: this.getAttribute('class-name') ?? undefined,
      onPrimaryClick: () => {
        this.dispatchEvent(new CustomEvent('primary-click', { bubbles: true, composed: true }));
        this._onPrimaryClick?.();
      },
      onMenuSelect: (itemId: string) => {
        this.dispatchEvent(
          new CustomEvent('menu-select', { detail: { itemId }, bubbles: true, composed: true }),
        );
        this._onMenuSelect?.(itemId);
      },
    };

    this._root.render(React.createElement(SplitActionButton, props));
  }
}

/**
 * Register the `<lp-split-action-button>` custom element.
 */
export function registerSplitActionButtonElement(tagName = 'lp-split-action-button') {
  if (!customElements.get(tagName)) {
    customElements.define(tagName, LPSplitActionButtonElement);
  }
}
