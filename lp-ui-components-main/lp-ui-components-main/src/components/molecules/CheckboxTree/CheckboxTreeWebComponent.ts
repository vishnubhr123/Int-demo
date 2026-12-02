import React from 'react';
import ReactDOM from 'react-dom/client';
import { CheckboxTree } from './CheckboxTree';
import type { CheckboxTreeNode, CheckboxTreeProps } from './types';

/**
 * `<lp-checkbox-tree>` Web Component wrapper for CheckboxTree.
 *
 * Since tree data is complex (nested nodes), configuration is done
 * via the `config` property setter rather than HTML attributes.
 *
 * @example
 * ```html
 * <lp-checkbox-tree label="Permissions"></lp-checkbox-tree>
 * <script>
 *   const tree = document.querySelector('lp-checkbox-tree');
 *   tree.config = {
 *     nodes: [
 *       { id: 'settings', label: 'Settings', children: [
 *         { id: 'users', label: 'Users', checked: true },
 *         { id: 'roles', label: 'Roles', checked: false },
 *       ]},
 *     ]
 *   };
 * </script>
 * ```
 *
 * @since 0.6.0
 */
export class LPCheckboxTreeElement extends HTMLElement {
  private _root: ReactDOM.Root | null = null;
  private _props: Partial<CheckboxTreeProps> = {};

  static get observedAttributes() {
    return ['label'];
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

  set config(props: Partial<CheckboxTreeProps>) {
    this._props = { ...this._props, ...props };
    this._render();
  }

  set nodes(nodes: CheckboxTreeNode[]) {
    this._props.nodes = nodes;
    this._render();
  }

  private _syncAttributes() {
    const label = this.getAttribute('label');
    if (label) this._props.label = label;
  }

  private _render() {
    if (!this._root) return;
    const { label = '', nodes = [], ...rest } = this._props;

    const handleToggleNode = (node: CheckboxTreeNode, checked: boolean) => {
      this.dispatchEvent(
        new CustomEvent('tree-toggle-node', {
          detail: { node, checked },
          bubbles: true,
        }),
      );
      this._props.onToggleNode?.(node, checked);
    };

    const handleToggleExpanded = (node: CheckboxTreeNode, expanded: boolean) => {
      this.dispatchEvent(
        new CustomEvent('tree-toggle-expanded', {
          detail: { node, expanded },
          bubbles: true,
        }),
      );
      this._props.onToggleExpanded?.(node, expanded);
    };

    this._root.render(
      React.createElement(CheckboxTree, {
        label,
        nodes,
        onToggleNode: handleToggleNode,
        onToggleExpanded: handleToggleExpanded,
        ...rest,
      }),
    );
  }
}

/**
 * Registers the `<lp-checkbox-tree>` custom element.
 */
export function registerCheckboxTreeElement(): void {
  if (!customElements.get('lp-checkbox-tree')) {
    customElements.define('lp-checkbox-tree', LPCheckboxTreeElement);
  }
}
