import React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { InputField } from './InputField';
import type { InputFieldProps } from './types';

/**
 * `<lp-input-field>` – Web Component wrapper for the InputField.
 *
 * @example
 * ```html
 * <lp-input-field label="Email" placeholder="you@company.com" type="email"></lp-input-field>
 * <lp-input-field label="Amount" prefix="$" numeric="true" placeholder="0.00"></lp-input-field>
 * ```
 *
 * @since 0.3.0
 */
export class LPInputFieldElement extends HTMLElement {
  private _root: Root | null = null;
  private _mounted = false;
  private _value = '';
  private _onChange?: (value: string) => void;

  static get observedAttributes() {
    return [
      'label',
      'value',
      'placeholder',
      'type',
      'input-mode',
      'numeric',
      'state',
      'helper-text',
      'error-text',
      'success-text',
      'caution-text',
      'prefix',
      'suffix',
      'disabled',
      'read-only',
      'required',
      'name',
      'autocomplete',
      'max-length',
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

  /** Set a change handler from JS */
  set onChange(fn: (value: string) => void) {
    this._onChange = fn;
    this._render();
  }

  /** Get/set value programmatically */
  get value(): string {
    return this._value;
  }

  set value(v: string) {
    this._value = v;
    this.setAttribute('value', v);
  }

  private _render() {
    if (!this._root || !this._mounted) return;

    const props: InputFieldProps = {
      label: this.getAttribute('label') ?? '',
      value: this.getAttribute('value') ?? undefined,
      placeholder: this.getAttribute('placeholder') ?? undefined,
      type: (this.getAttribute('type') as InputFieldProps['type']) ?? 'text',
      inputMode: (this.getAttribute('input-mode') as InputFieldProps['inputMode']) ?? undefined,
      numeric: this.getAttribute('numeric') === 'true',
      state: (this.getAttribute('state') as InputFieldProps['state']) ?? 'default',
      helperText: this.getAttribute('helper-text') ?? undefined,
      errorText: this.getAttribute('error-text') ?? undefined,
      successText: this.getAttribute('success-text') ?? undefined,
      cautionText: this.getAttribute('caution-text') ?? undefined,
      prefix: this.getAttribute('prefix') ?? undefined,
      suffix: this.getAttribute('suffix') ?? undefined,
      disabled: this.getAttribute('disabled') === '' || this.getAttribute('disabled') === 'true',
      readOnly: this.getAttribute('read-only') === 'true',
      required: this.getAttribute('required') === '' || this.getAttribute('required') === 'true',
      name: this.getAttribute('name') ?? undefined,
      autoComplete: this.getAttribute('autocomplete') ?? undefined,
      maxLength: this.getAttribute('max-length') ? Number(this.getAttribute('max-length')) : undefined,
      className: this.getAttribute('class-name') ?? undefined,
      onChange: (val: string) => {
        this._value = val;
        this.dispatchEvent(new CustomEvent('input-change', { detail: { value: val }, bubbles: true, composed: true }));
        this._onChange?.(val);
      },
    };

    this._root.render(React.createElement(InputField, props));
  }
}

/**
 * Register the `<lp-input-field>` custom element.
 */
export function registerInputFieldElement(tagName = 'lp-input-field') {
  if (!customElements.get(tagName)) {
    customElements.define(tagName, LPInputFieldElement);
  }
}
