import React from 'react';
import ReactDOM from 'react-dom/client';
import { RadioField } from './RadioField';
import type { RadioFieldProps } from './types';

/**
 * `<lp-radio-field>` Web Component wrapper for RadioField.
 *
 * @example
 * ```html
 * <lp-radio-field name="plan" value="basic" label="Basic" checked></lp-radio-field>
 * <lp-radio-field name="plan" value="pro" label="Pro"></lp-radio-field>
 * ```
 *
 * @since 0.5.0
 */
export class LPRadioFieldElement extends HTMLElement {
  private _root: ReactDOM.Root | null = null;
  private _props: Partial<RadioFieldProps> = {};

  static get observedAttributes() {
    return ['label', 'value', 'name', 'checked', 'disabled', 'error', 'explainer'];
  }

  connectedCallback() {
    this._root = ReactDOM.createRoot(this);
    this._render();
  }

  disconnectedCallback() {
    this._root?.unmount();
    this._root = null;
  }

  attributeChangedCallback() {
    this._syncAttributes();
    this._render();
  }

  set config(props: Partial<RadioFieldProps>) {
    this._props = { ...this._props, ...props };
    this._render();
  }

  private _syncAttributes() {
    const label = this.getAttribute('label');
    const value = this.getAttribute('value');
    const name = this.getAttribute('name');
    const checked = this.hasAttribute('checked');
    const disabled = this.hasAttribute('disabled');
    const error = this.hasAttribute('error');
    const explainer = this.getAttribute('explainer');

    if (label) this._props.label = label;
    if (value) this._props.value = value;
    if (name) this._props.name = name;
    this._props.checked = checked;
    this._props.disabled = disabled;
    this._props.error = error;
    if (explainer) this._props.explainer = explainer;
  }

  private _render() {
    if (!this._root) return;
    const { label = '', value = '', name = '', ...rest } = this._props;

    const handleChange = (val: string) => {
      this.dispatchEvent(new CustomEvent('radio-change', { detail: { value: val }, bubbles: true }));
    };

    this._root.render(React.createElement(RadioField, { label, value, name, onChange: handleChange, ...rest }));
  }
}

/**
 * Registers the `<lp-radio-field>` custom element.
 * Call once at app boot or import the side-effect entry.
 */
export function registerRadioFieldElement(): void {
  if (!customElements.get('lp-radio-field')) {
    customElements.define('lp-radio-field', LPRadioFieldElement);
  }
}
