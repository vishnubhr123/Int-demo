import React from 'react';
import { LPWebComponentBase } from '../../LPWebComponentBase';
import { Modal } from './Modal';
import type { ModalProps } from './types';

/**
 * `<lp-modal>` – Web Component wrapper for the Modal.
 *
 * @example
 * ```html
 * <lp-modal title="Confirm" primary-action="Save"></lp-modal>
 * <script>
 *   const modal = document.querySelector('lp-modal');
 *   modal.open = true;
 *   modal.bodyContent = '<p>Are you sure?</p>';
 *   modal.addEventListener('modal-close', () => modal.open = false);
 *   modal.addEventListener('primary-action', () => { save(); modal.open = false; });
 * </script>
 * ```
 *
 * @since 0.3.0
 */
export class LPModalElement extends LPWebComponentBase {
  private _open = false;
  private _bodyContent = '';

  static get observedAttributes() {
    return [
      'open',
      'title',
      'variant',
      'primary-action',
      'secondary-action',
      'dismissible',
      'loading',
      'width',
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

    const props: ModalProps = {
      open: this.hasAttribute('open') || this._open,
      onClose: () => {
        this._open = false;
        this.removeAttribute('open');
        this.dispatchEvent(new CustomEvent('modal-close', { bubbles: true, composed: true }));
        this._render();
      },
      title: this.getAttribute('title') ?? '',
      children: React.createElement('div', { dangerouslySetInnerHTML: { __html: this._bodyContent } }),
      variant: (this.getAttribute('variant') as ModalProps['variant']) ?? 'decision',
      primaryAction: this.getAttribute('primary-action') ?? undefined,
      onPrimaryAction: () => {
        this.dispatchEvent(new CustomEvent('primary-action', { bubbles: true, composed: true }));
      },
      secondaryAction: this.getAttribute('secondary-action') ?? 'Cancel',
      dismissible: this.getAttribute('dismissible') !== 'false',
      loading: this.getAttribute('loading') === 'true',
      width: this.getAttribute('width') ?? '480px',
      className: this.getAttribute('class-name') ?? undefined,
    };

    this._root.render(React.createElement(Modal, props));
  }
}

/**
 * Register the `<lp-modal>` custom element.
 */
export function registerModalElement(tagName = 'lp-modal') {
  if (!customElements.get(tagName)) {
    customElements.define(tagName, LPModalElement);
  }
}
