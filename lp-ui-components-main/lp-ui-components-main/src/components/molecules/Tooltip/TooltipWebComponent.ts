import React from 'react';
import ReactDOM from 'react-dom/client';
import { Tooltip } from './Tooltip';
import type { TooltipProps } from './types';

/**
 * `<lp-tooltip>` Web Component wrapper for Tooltip.
 *
 * Wraps the first child element inside a Tooltip.
 *
 * @example
 * ```html
 * <lp-tooltip content="Reload data" placement="bottom">
 *   <button aria-label="Refresh">↻</button>
 * </lp-tooltip>
 * ```
 *
 * @since 0.5.0
 */
export class LPTooltipElement extends HTMLElement {
  private _root: ReactDOM.Root | null = null;
  private _mountPoint: HTMLDivElement | null = null;
  private readonly _props: Partial<TooltipProps> = {};

  static get observedAttributes() {
    return ['content', 'placement', 'show-delay', 'hide-delay', 'disabled'];
  }

  connectedCallback() {
    // Create a mount point for React that wraps the slotted content
    this._mountPoint = document.createElement('div');
    this._mountPoint.style.display = 'contents';
    this.appendChild(this._mountPoint);
    this._root = ReactDOM.createRoot(this._mountPoint);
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

  private _syncAttributes() {
    const content = this.getAttribute('content');
    const placement = this.getAttribute('placement') as TooltipProps['placement'] | null;
    const showDelay = this.getAttribute('show-delay');
    const hideDelay = this.getAttribute('hide-delay');
    const disabled = this.hasAttribute('disabled');

    if (content) this._props.content = content;
    if (placement) this._props.placement = placement;
    if (showDelay) this._props.showDelay = Number(showDelay);
    if (hideDelay) this._props.hideDelay = Number(hideDelay);
    this._props.disabled = disabled;
  }

  private _render() {
    if (!this._root) return;
    const { content = '', ...rest } = this._props;

    // Use a span as the trigger child since we can't forward slotted elements easily
    const triggerText = this.getAttribute('trigger-text') ?? this.textContent?.trim() ?? '';

    this._root.render(
      React.createElement(
        Tooltip,
        { content, ...rest } as TooltipProps,
        React.createElement('span', { style: { cursor: 'default' } }, triggerText),
      ),
    );
  }
}

/**
 * Registers the `<lp-tooltip>` custom element.
 * Call once at app boot or import the side-effect entry.
 */
export function registerTooltipElement(): void {
  if (!customElements.get('lp-tooltip')) {
    customElements.define('lp-tooltip', LPTooltipElement);
  }
}
