import React from 'react';
import { LPWebComponentBase } from '../../LPWebComponentBase';
import { Drawer } from './Drawer';
import type { DrawerProps } from './types';

/**
 * `<lp-drawer>` – Web Component wrapper for the Drawer.
 *
 * @example
 * ```html
 * <lp-drawer title="Manage Columns" primary-action="Save" secondary-action="Reset"></lp-drawer>
 * <script>
 *   const drawer = document.querySelector('lp-drawer');
 *   drawer.open = true;
 *   drawer.bodyContent = '<p>Column rows go here</p>';
 *   drawer.addEventListener('drawer-close', () => drawer.open = false);
 *   drawer.addEventListener('primary-action', () => { save(); drawer.open = false; });
 *   drawer.addEventListener('secondary-action', () => reset());
 * </script>
 * ```
 *
 * @since 0.9.0
 */
export class LPDrawerElement extends LPWebComponentBase {
  private _open = false;
  private _bodyContent = '';

  static get observedAttributes() {
    return [
      'open',
      'title',
      'variant',
      'side',
      'modal',
      'dismissible',
      'close-on-backdrop-click',
      'portal',
      'width',
      'min-width',
      'max-width',
      'description',
      'primary-action',
      'secondary-action',
      'loading',
      'primary-disabled',
      'class-name',
    ];
  }

  protected get _containerTag(): string {
    return 'div';
  }

  set open(v: boolean) {
    this._open = v;
    if (v) this.setAttribute('open', '');
    else this.removeAttribute('open');
    this._render();
  }

  get open(): boolean {
    return this._open;
  }

  set bodyContent(html: string) {
    this._bodyContent = html;
    this._render();
  }

  protected _render() {
    if (!this._root || !this._mounted) return;

    const props: DrawerProps = {
      open: this.hasAttribute('open') || this._open,
      onClose: () => {
        this._open = false;
        this.removeAttribute('open');
        this.dispatchEvent(new CustomEvent('drawer-close', { bubbles: true, composed: true }));
        this._render();
      },
      title: this.getAttribute('title') ?? '',
      children: React.createElement('div', {
        dangerouslySetInnerHTML: { __html: this._bodyContent },
      }),
      variant: (this.getAttribute('variant') as DrawerProps['variant']) ?? 'panel',
      side: (this.getAttribute('side') as DrawerProps['side']) ?? 'right',
      modal: this.getAttribute('modal') !== 'false',
      dismissible: this.getAttribute('dismissible') !== 'false',
      closeOnBackdropClick: this.getAttribute('close-on-backdrop-click') === 'true',
      portal: false, // Web Component renders inside shadow root
      width: this.getAttribute('width') ?? '302px',
      minWidth: this.getAttribute('min-width') ?? '240px',
      maxWidth: this.getAttribute('max-width') ?? '90vw',
      description: this.getAttribute('description') ?? undefined,
      primaryAction: this.getAttribute('primary-action') ?? undefined,
      onPrimaryAction: () => {
        this.dispatchEvent(new CustomEvent('primary-action', { bubbles: true, composed: true }));
      },
      secondaryAction: this.getAttribute('secondary-action') ?? undefined,
      onSecondaryAction: () => {
        this.dispatchEvent(
          new CustomEvent('secondary-action', { bubbles: true, composed: true }),
        );
      },
      loading: this.getAttribute('loading') === 'true',
      primaryDisabled: this.getAttribute('primary-disabled') === 'true',
      className: this.getAttribute('class-name') ?? undefined,
    };

    this._root.render(React.createElement(Drawer, props));
  }
}

/**
 * Register the `<lp-drawer>` custom element.
 */
export function registerDrawerElement(tagName = 'lp-drawer') {
  if (!customElements.get(tagName)) {
    customElements.define(tagName, LPDrawerElement);
  }
}
