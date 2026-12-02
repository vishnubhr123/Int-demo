import React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { SwitchField } from './SwitchField';
import type { SwitchFieldProps } from './types';

/**
 * `<lp-switch-field>` – Web Component wrapper for SwitchField.
 *
 * @example
 * ```html
 * <lp-switch-field label="Notifications" checked></lp-switch-field>
 * <script>
 *   const sw = document.querySelector('lp-switch-field');
 *   sw.addEventListener('switch-change', (e) => console.log(e.detail.checked));
 * </script>
 * ```
 *
 * @since 0.3.0
 */
export class LPSwitchFieldElement extends HTMLElement {
  private _root: Root | null = null;
  private _mounted = false;
  private _checked = false;

  static get observedAttributes() {
    return ['label', 'checked', 'disabled', 'explainer', 'name', 'class-name'];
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
    this._checked = this.hasAttribute('checked');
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

  set checked(v: boolean) {
    this._checked = v;
    if (v) this.setAttribute('checked', '');
    else this.removeAttribute('checked');
    this._render();
  }

  get checked(): boolean {
    return this._checked;
  }

  private _render() {
    if (!this._root || !this._mounted) return;

    const props: SwitchFieldProps = {
      label: this.getAttribute('label') ?? '',
      checked: this._checked,
      disabled: this.getAttribute('disabled') === '' || this.getAttribute('disabled') === 'true',
      explainer: this.getAttribute('explainer') ?? undefined,
      name: this.getAttribute('name') ?? undefined,
      className: this.getAttribute('class-name') ?? undefined,
      onChange: (val: boolean) => {
        this._checked = val;
        if (val) this.setAttribute('checked', '');
        else this.removeAttribute('checked');
        this.dispatchEvent(
          new CustomEvent('switch-change', { detail: { checked: val }, bubbles: true, composed: true }),
        );
        this._render();
      },
    };

    this._root.render(React.createElement(SwitchField, props));
  }
}

export function registerSwitchFieldElement(tagName = 'lp-switch-field') {
  if (!customElements.get(tagName)) {
    customElements.define(tagName, LPSwitchFieldElement);
  }
}
