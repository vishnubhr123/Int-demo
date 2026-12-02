import React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { SingleSelect } from './SingleSelect';
import type { SingleSelectProps, SelectOption } from './types';

/**
 * `<lp-single-select>` – Web Component wrapper for SingleSelect.
 *
 * @example
 * ```html
 * <lp-single-select label="Department" placeholder="Select"></lp-single-select>
 * <script>
 *   const el = document.querySelector('lp-single-select');
 *   el.options = [
 *     { value: 'eng', label: 'Engineering' },
 *     { value: 'sales', label: 'Sales' },
 *   ];
 *   el.addEventListener('value-change', (e) => console.log(e.detail.value));
 * </script>
 * ```
 *
 * @since 0.3.0
 */
export class LPSingleSelectElement extends HTMLElement {
  private _root: Root | null = null;
  private _mounted = false;
  private _options: SelectOption[] = [];
  private _value?: string;
  private _onChange?: (value: string) => void;

  static get observedAttributes() {
    return ['label', 'value', 'placeholder', 'disabled', 'required', 'error-text', 'helper-text', 'name', 'class-name'];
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

  /** Set options programmatically. */
  set options(opts: SelectOption[]) {
    this._options = opts;
    this._render();
  }

  get options(): SelectOption[] {
    return this._options;
  }

  /** Get/set value. */
  set value(v: string | undefined) {
    this._value = v;
    if (v) this.setAttribute('value', v);
    else this.removeAttribute('value');
    this._render();
  }

  get value(): string | undefined {
    return this._value;
  }

  /** Set change handler from JS. */
  set onChange(fn: (value: string) => void) {
    this._onChange = fn;
    this._render();
  }

  private _render() {
    if (!this._root || !this._mounted) return;

    const props: SingleSelectProps = {
      label: this.getAttribute('label') ?? '',
      value: this.getAttribute('value') ?? this._value,
      placeholder: this.getAttribute('placeholder') ?? undefined,
      options: this._options,
      disabled: this.getAttribute('disabled') === '' || this.getAttribute('disabled') === 'true',
      required: this.getAttribute('required') === '' || this.getAttribute('required') === 'true',
      errorText: this.getAttribute('error-text') ?? undefined,
      helperText: this.getAttribute('helper-text') ?? undefined,
      name: this.getAttribute('name') ?? undefined,
      className: this.getAttribute('class-name') ?? undefined,
      onChange: (val: string) => {
        this._value = val;
        this.setAttribute('value', val);
        this.dispatchEvent(new CustomEvent('value-change', { detail: { value: val }, bubbles: true, composed: true }));
        this._onChange?.(val);
      },
    };

    this._root.render(React.createElement(SingleSelect, props));
  }
}

/**
 * Register the `<lp-single-select>` custom element.
 */
export function registerSingleSelectElement(tagName = 'lp-single-select') {
  if (!customElements.get(tagName)) {
    customElements.define(tagName, LPSingleSelectElement);
  }
}
