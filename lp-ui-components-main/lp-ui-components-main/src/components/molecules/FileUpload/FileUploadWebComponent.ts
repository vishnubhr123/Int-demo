import React from 'react';
import { LPWebComponentBase } from '../../LPWebComponentBase';
import { FileUpload } from './FileUpload';
import type { FileUploadProps } from './types';

/**
 * `<lp-file-upload>` – Web Component wrapper for the FileUpload.
 *
 * @example
 * ```html
 * <lp-file-upload accept=".pdf,.csv" multiple helper-text="PDF or CSV up to 10MB"></lp-file-upload>
 * ```
 *
 * @since 0.5.0
 */
export class LPFileUploadElement extends LPWebComponentBase {
  private _onUpload?: (files: File[]) => void;
  private _validate?: FileUploadProps['validate'];

  static get observedAttributes() {
    return [
      'accept',
      'multiple',
      'max-file-size',
      'max-files',
      'disabled',
      'disabled-reason',
      'label',
      'helper-text',
      'aria-label',
      'class-name',
    ];
  }

  /** Set upload handler from JS. */
  set onUpload(fn: (files: File[]) => void) {
    this._onUpload = fn;
    this._render();
  }

  /** Set custom validation from JS. */
  set validate(fn: FileUploadProps['validate']) {
    this._validate = fn;
    this._render();
  }

  protected _render() {
    if (!this._root || !this._mounted) return;

    const maxFileSize = this.getAttribute('max-file-size');
    const maxFiles = this.getAttribute('max-files');

    const props: FileUploadProps = {
      accept: this.getAttribute('accept') ?? undefined,
      multiple: this.getAttribute('multiple') === '' || this.getAttribute('multiple') === 'true',
      maxFileSize: maxFileSize ? parseInt(maxFileSize, 10) : undefined,
      maxFiles: maxFiles ? parseInt(maxFiles, 10) : undefined,
      disabled: this.getAttribute('disabled') === '' || this.getAttribute('disabled') === 'true',
      disabledReason: this.getAttribute('disabled-reason') ?? undefined,
      label: this.getAttribute('label') ?? undefined,
      helperText: this.getAttribute('helper-text') ?? undefined,
      ariaLabel: this.getAttribute('aria-label') ?? undefined,
      className: this.getAttribute('class-name') ?? undefined,
      validate: this._validate,
      onUpload: (files: File[]) => {
        this.dispatchEvent(new CustomEvent('file-upload', { bubbles: true, composed: true, detail: { files } }));
        this._onUpload?.(files);
      },
      onRemove: (file) => {
        this.dispatchEvent(new CustomEvent('file-remove', { bubbles: true, composed: true, detail: { file } }));
      },
      onValidationError: (errors) => {
        this.dispatchEvent(
          new CustomEvent('file-validation-error', { bubbles: true, composed: true, detail: { errors } }),
        );
      },
    };

    this._root.render(React.createElement(FileUpload, props));
  }
}

/**
 * Register the `<lp-file-upload>` custom element.
 */
export function registerFileUploadElement(tagName = 'lp-file-upload') {
  if (!customElements.get(tagName)) {
    customElements.define(tagName, LPFileUploadElement);
  }
}
