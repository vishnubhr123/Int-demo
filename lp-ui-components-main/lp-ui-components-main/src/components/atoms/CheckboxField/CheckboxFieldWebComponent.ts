import React from 'react';
import ReactDOM from 'react-dom/client';
import { CheckboxField } from './CheckboxField';
import type { CheckboxFieldProps } from './types';

/**
 * `<lp-checkbox-field>` Web Component wrapper for CheckboxField.
 *
 * @example
 * ```html
 * <lp-checkbox-field label="Accept terms" checked></lp-checkbox-field>
 * <lp-checkbox-field label="Select all" indeterminate></lp-checkbox-field>
 * ```
 *
 * @since 0.5.0
 */
export class LPCheckboxFieldElement extends HTMLElement {
  private _root: ReactDOM.Root | null = null;
  private _props: Partial<CheckboxFieldProps> = {};

  static get observedAttributes() {
    return ['label', 'checked', 'indeterminate', 'disabled', 'name', 'value', 'explainer'];
  }

  connectedCallback() {
    this._root = ReactDOM.createRoot(this);
    this._syncAttributes();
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

  set config(props: Partial<CheckboxFieldProps>) {
    this._props = { ...this._props, ...props };
    this._render();
  }

  private _syncAttributes() {
    const label = this.getAttribute('label');
    const checked = this.hasAttribute('checked');
    const indeterminate = this.hasAttribute('indeterminate');
    const disabled = this.hasAttribute('disabled');
    const name = this.getAttribute('name');
    const value = this.getAttribute('value');
    const explainer = this.getAttribute('explainer');

    if (label) this._props.label = label;
    this._props.checked = checked;
    this._props.indeterminate = indeterminate;
    this._props.disabled = disabled;
    if (name) this._props.name = name;
    if (value) this._props.value = value;
    if (explainer) this._props.explainer = explainer;
  }

  private _render() {
    if (!this._root) return;
    const { label = '', ...rest } = this._props;

    const handleChange = (val: boolean) => {
      if (val) {
        this.setAttribute('checked', '');
      } else {
        this.removeAttribute('checked');
      }
      this.dispatchEvent(new CustomEvent('checkbox-change', { detail: { checked: val }, bubbles: true }));
    };

    this._root.render(React.createElement(CheckboxField, { label, onChange: handleChange, ...rest }));
  }
}

/**
 * Registers the `<lp-checkbox-field>` custom element.
 */
export function registerCheckboxFieldElement(): void {
  if (!customElements.get('lp-checkbox-field')) {
    customElements.define('lp-checkbox-field', LPCheckboxFieldElement);
  }
}
