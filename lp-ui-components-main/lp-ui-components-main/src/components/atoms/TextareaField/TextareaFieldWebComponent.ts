import React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { TextareaField } from './TextareaField';
import type { TextareaFieldProps } from './types';

/**
 * `<lp-textarea-field>` – Web Component wrapper for TextareaField.
 *
 * @example
 * ```html
 * <lp-textarea-field label="Notes" placeholder="Add notes..." rows="5"></lp-textarea-field>
 * ```
 *
 * @since 0.4.0
 */
export class LPTextareaFieldElement extends HTMLElement {
  private _root: Root | null = null;
  private _mounted = false;
  private _value = '';
  private _onChange?: (value: string) => void;

  static get observedAttributes() {
    return [
      'label',
      'value',
      'placeholder',
      'state',
      'helper-text',
      'error-text',
      'rows',
      'resize',
      'disabled',
      'read-only',
      'required',
      'name',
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
    const container = document.createElement('span');
    container.style.display = 'block';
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

  set onChange(fn: (value: string) => void) {
    this._onChange = fn;
    this._render();
  }

  private _render() {
    if (!this._root || !this._mounted) return;

    const props: TextareaFieldProps = {
      label: this.getAttribute('label') ?? '',
      value: this._value || (this.getAttribute('value') ?? undefined),
      placeholder: this.getAttribute('placeholder') ?? undefined,
      state: (this.getAttribute('state') as TextareaFieldProps['state']) ?? 'default',
      helperText: this.getAttribute('helper-text') ?? undefined,
      errorText: this.getAttribute('error-text') ?? undefined,
      rows: this.getAttribute('rows') ? Number(this.getAttribute('rows')) : undefined,
      resize: (this.getAttribute('resize') as TextareaFieldProps['resize']) ?? undefined,
      disabled: this.getAttribute('disabled') === '' || this.getAttribute('disabled') === 'true',
      readOnly: this.getAttribute('read-only') === '' || this.getAttribute('read-only') === 'true',
      required: this.getAttribute('required') === '' || this.getAttribute('required') === 'true',
      name: this.getAttribute('name') ?? undefined,
      maxLength: this.getAttribute('max-length') ? Number(this.getAttribute('max-length')) : undefined,
      className: this.getAttribute('class-name') ?? undefined,
      onChange: (val: string) => {
        this._value = val;
        this.dispatchEvent(new CustomEvent('value-change', { bubbles: true, composed: true, detail: { value: val } }));
        this._onChange?.(val);
        this._render();
      },
    };

    this._root.render(React.createElement(TextareaField, props));
  }
}

/**
 * Register the `<lp-textarea-field>` custom element.
 */
export function registerTextareaFieldElement(tagName = 'lp-textarea-field') {
  if (!customElements.get(tagName)) {
    customElements.define(tagName, LPTextareaFieldElement);
  }
}
