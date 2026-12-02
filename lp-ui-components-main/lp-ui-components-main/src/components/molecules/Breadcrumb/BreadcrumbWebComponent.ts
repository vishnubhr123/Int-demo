import React from 'react';
import { createRoot, Root } from 'react-dom/client';
import { Breadcrumb } from './Breadcrumb';
import type { BreadcrumbProps, BreadcrumbItem } from './types';

export class LPBreadcrumbElement extends HTMLElement {
  private _root: Root | null = null;
  private _mounted = false;
  private _items: BreadcrumbItem[] = [];

  static get observedAttributes() {
    return ['class-name'];
  }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
  }

  connectedCallback() {
    this._mounted = true;
    const c = document.createElement('div');
    this.shadowRoot!.appendChild(c);
    this._root = createRoot(c);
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

  set items(v: BreadcrumbItem[]) {
    this._items = v;
    this._render();
  }
  get items() {
    return this._items;
  }

  private _render() {
    if (!this._root || !this._mounted) return;
    const props: BreadcrumbProps = {
      items: this._items,
      className: this.getAttribute('class-name') ?? undefined,
    };
    this._root.render(React.createElement(Breadcrumb, props));
  }
}

export function registerBreadcrumbElement(tagName = 'lp-breadcrumb') {
  if (!customElements.get(tagName)) {
    customElements.define(tagName, LPBreadcrumbElement);
  }
}
