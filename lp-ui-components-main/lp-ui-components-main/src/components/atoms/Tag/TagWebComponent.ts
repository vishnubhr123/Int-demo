import React from 'react';
import { LPWebComponentBase } from '../../LPWebComponentBase';
import { Tag } from './Tag';
import type { TagProps } from './types';

/**
 * `<lp-tag>` – Web Component wrapper for the Tag.
 *
 * @example
 * ```html
 * <lp-tag label="Pending" color="#ea580c" variant="outlined"></lp-tag>
 * <lp-tag label="Active" color="#16a34a" variant="filled" size="lg"></lp-tag>
 * <lp-tag label="John Doe" color="#7c3aed" variant="soft"></lp-tag>
 * ```
 *
 * @since 0.1.0
 */
export class LPTagElement extends LPWebComponentBase {
  static get observedAttributes() {
    return [
      'label',
      'color',
      'variant',
      'importance',
      'tone',
      'size',
      'shape',
      'tooltip',
      'live-status',
      'removable',
      'class-name',
      'aria-label',
    ];
  }

  protected _render() {
    if (!this._root || !this._mounted) return;

    const props: TagProps = {
      label: this.getAttribute('label') ?? '',
      color: this.getAttribute('color') ?? '#6b7280',
      variant: (this.getAttribute('variant') as TagProps['variant']) ?? 'outlined',
      importance: (this.getAttribute('importance') as TagProps['importance']) ?? undefined,
      tone: (this.getAttribute('tone') as TagProps['tone']) ?? undefined,
      size: (this.getAttribute('size') as TagProps['size']) ?? 'md',
      shape: (this.getAttribute('shape') as TagProps['shape']) ?? 'pill',
      tooltip: this.getAttribute('tooltip') ?? undefined,
      liveStatus: this.getAttribute('live-status') === 'true',
      removable: this.getAttribute('removable') === 'true',
      className: this.getAttribute('class-name') ?? undefined,
      ariaLabel: this.getAttribute('aria-label') ?? undefined,
    };

    this._root.render(React.createElement(Tag, props));
  }
}

/**
 * Register the `<lp-tag>` custom element.
 */
export function registerTagElement(tagName = 'lp-tag') {
  if (!customElements.get(tagName)) {
    customElements.define(tagName, LPTagElement);
  }
}
