import React from 'react';
import { LPWebComponentBase } from '../../LPWebComponentBase';
import { LineItemEditor } from './LineItemEditor';
import { LineItemEditorEditable } from './LineItemEditorEditable';
import type { InvoiceLineItemSource } from './types';
import type { FieldDescriptor, SemanticsConfig } from './schema';
import type { SelectOption } from '../../atoms/SingleSelect';

/**
 * `<lp-line-item-editor>` — Web Component for the Line-Item Editor.
 *
 * EDITABLE BY DEFAULT and DYNAMIC. Every field is editable unless the schema
 * marks it `editable: false`. Edits are reported via a `lp-edit` CustomEvent
 * (`detail: { rowId, fieldId, value }`) and via an optional `onEditCell`
 * property.
 *
 * Two ways to supply data:
 *
 * 1. **Simple / invoice (attribute):** JSON on the `invoice` attribute renders
 *    the built-in invoice columns.
 *    ```html
 *    <lp-line-item-editor
 *      invoice='{"lineItems":[{"rowId":"1","itemName":"Widget","quantity":2,"unitPrice":3,"extendedPrice":6}]}'
 *    ></lp-line-item-editor>
 *    ```
 *
 * 2. **Dynamic (JS properties):** set a custom field schema + rows + semantics
 *    from script (rich objects can't be HTML attributes). Any platform's shape.
 *    ```js
 *    const el = document.querySelector('lp-line-item-editor');
 *    el.fields = [{ id: 'product', label: 'Product', kind: 'text', flex: true }, ...];
 *    el.rows = [{ rowId: '1', product: 'Apples', ... }];
 *    el.semantics = { derivedCheck: {...} };
 *    el.addEventListener('lp-edit', (e) => console.log(e.detail));
 *    ```
 *
 * Set `readonly` (attribute or property) to render a non-editable table.
 *
 * @since 0.3.0
 */
export class LPLineItemEditorElement extends LPWebComponentBase {
  private _fields?: FieldDescriptor[];
  private _semantics?: SemanticsConfig;
  private _rows?: Array<Record<string, unknown>>;
  private _uomOptions?: SelectOption[];
  private _glCodeOptions?: SelectOption[];
  private _onEditCell?: (rowId: string, fieldId: string, value: string) => void;

  protected get _containerTag(): string {
    return 'div';
  }

  static get observedAttributes() {
    return [
      'invoice',
      'heading',
      'structured-only',
      'show-gl-code',
      'readonly',
      'hide-header',
      'hide-subtotal',
    ];
  }

  // ── Dynamic data via JS properties (rich objects can't be attributes) ─────
  set fields(v: FieldDescriptor[] | undefined) {
    this._fields = v;
    this._render();
  }
  get fields(): FieldDescriptor[] | undefined {
    return this._fields;
  }

  set semantics(v: SemanticsConfig | undefined) {
    this._semantics = v;
    this._render();
  }
  get semantics(): SemanticsConfig | undefined {
    return this._semantics;
  }

  /** Rows for dynamic mode (keyed by field id). Alternative to the `invoice` attribute. */
  set rows(v: Array<Record<string, unknown>> | undefined) {
    this._rows = v;
    this._render();
  }
  get rows(): Array<Record<string, unknown>> | undefined {
    return this._rows;
  }

  set uomOptions(v: SelectOption[] | undefined) {
    this._uomOptions = v;
    this._render();
  }
  get uomOptions(): SelectOption[] | undefined {
    return this._uomOptions;
  }

  set glCodeOptions(v: SelectOption[] | undefined) {
    this._glCodeOptions = v;
    this._render();
  }
  get glCodeOptions(): SelectOption[] | undefined {
    return this._glCodeOptions;
  }

  set onEditCell(v: ((rowId: string, fieldId: string, value: string) => void) | undefined) {
    this._onEditCell = v;
  }
  get onEditCell(): ((rowId: string, fieldId: string, value: string) => void) | undefined {
    return this._onEditCell;
  }

  set readonly(v: boolean) {
    if (v) this.setAttribute('readonly', '');
    else this.removeAttribute('readonly');
    this._render();
  }
  get readonly(): boolean {
    return this.hasAttribute('readonly');
  }

  private _parseInvoice(): InvoiceLineItemSource {
    // Dynamic rows set via the `rows` property take precedence over the attribute.
    if (this._rows) return { lineItems: this._rows } as unknown as InvoiceLineItemSource;
    const raw = this.getAttribute('invoice');
    if (!raw) return {};
    try {
      const parsed = JSON.parse(raw) as InvoiceLineItemSource;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      // Malformed JSON → render an empty (not broken) grid.
      return {};
    }
  }

  /** Emit a `lp-edit` CustomEvent and invoke the optional onEditCell property. */
  private _emitEdit = (rowId: string, fieldId: string, value: string) => {
    this._onEditCell?.(rowId, fieldId, value);
    this.dispatchEvent(
      new CustomEvent('lp-edit', { detail: { rowId, fieldId, value }, bubbles: true, composed: true }),
    );
  };

  protected _render() {
    if (!this._root || !this._mounted) return;

    const heading = this.getAttribute('heading') ?? 'Line items';
    const showGlCode = this.getAttribute('show-gl-code') !== 'false';
    const showHeader = this.getAttribute('hide-header') !== 'true';
    const showSubtotal = this.getAttribute('hide-subtotal') !== 'true';

    // Read-only path: LineItemEditor without a review session.
    if (this.readonly) {
      this._root.render(
        React.createElement(LineItemEditor, {
          invoice: this._parseInvoice(),
          fields: this._fields,
          semantics: this._semantics,
          heading,
          deriveOptions: { structuredOnly: this.getAttribute('structured-only') === 'true' },
          showGlCode,
          uomOptions: this._uomOptions,
          glCodeOptions: this._glCodeOptions,
          showHeader,
          showSubtotal,
        }),
      );
      return;
    }

    // Default: EDITABLE. An internal wrapper owns the review session so every
    // field is editable without the consumer wiring the React hook.
    this._root.render(
      React.createElement(LineItemEditorEditable, {
        invoice: this._parseInvoice(),
        fields: this._fields,
        semantics: this._semantics,
        heading,
        showGlCode,
        uomOptions: this._uomOptions,
        glCodeOptions: this._glCodeOptions,
        onEdit: this._emitEdit,
        // No inline add-line row in the Web Component reference.
        allowAddLine: false,
        showHeader,
        showSubtotal,
      }),
    );
  }
}

/**
 * Register the `<lp-line-item-editor>` custom element.
 */
export function registerLineItemEditorElement(tagName = 'lp-line-item-editor') {
  if (!customElements.get(tagName)) {
    customElements.define(tagName, LPLineItemEditorElement);
  }
}
