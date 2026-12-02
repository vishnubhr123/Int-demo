/**
 * CheckboxTree component types.
 *
 * Represents a hierarchical multi-select tree where parent node state
 * is derived from child checkbox selections. Supports up to 3 levels
 * of nesting for permissions, categories, or nested settings.
 *
 * ## Disabled Cascade
 *
 * Set `disabled: true` on any node to disable it **and all its descendants**.
 * You only need to mark the ancestor — children inherit the disabled state
 * at render time without mutating your data:
 *
 * ```
 * Level 1: disabled=false  →  enabled
 *   Level 2: disabled=true   →  disabled
 *     Level 3: (no disabled)  →  disabled (inherited from Level 2)
 * ```
 *
 * ## Tooltip Cascade
 *
 * Set `tooltip` on any node to show a hover tooltip (uses the Tooltip component).
 * Priority rules:
 *
 * - If a **disabled parent** has a tooltip, all its descendants show the
 *   **parent's tooltip** (explaining why the section is locked).
 * - If the parent is **not disabled**, each child shows its **own tooltip**.
 *
 * ## Example
 *
 * ```ts
 * const nodes: CheckboxTreeNode[] = [
 *   {
 *     id: 'billing',
 *     label: 'Billing',
 *     disabled: true,                         // disables all children
 *     tooltip: 'Not included in your plan',   // shown on all children too
 *     expanded: true,
 *     children: [
 *       { id: 'invoices', label: 'Invoices' },
 *       { id: 'payments', label: 'Payments', tooltip: 'Requires billing' },
 *     ],
 *   },
 *   {
 *     id: 'settings',
 *     label: 'Settings',
 *     expanded: true,
 *     children: [
 *       { id: 'general', label: 'General', checked: true },
 *       { id: 'security', label: 'Security', tooltip: 'Configure 2FA' },
 *     ],
 *   },
 * ];
 * ```
 *
 * Design-system alignment:
 * - Uses CheckboxField geometry for indicators (16px × 16px, 4px radius)
 * - Parent shows indeterminate (mixed) state when partially selected
 * - Disclosure chevron for expand/collapse
 * - Keyboard navigation per WAI-ARIA tree pattern
 *
 * @see design-system/components/molecules/checkbox-tree.yaml
 * @since 0.6.0
 */

/**
 * A node in the checkbox tree hierarchy.
 *
 * Only set `disabled` and `tooltip` on the node that owns the state.
 * Children of a disabled parent automatically inherit both the disabled
 * state and the parent's tooltip — you don't need to repeat them on
 * every child in your data.
 */
export interface CheckboxTreeNode {
  /**
   * Unique identifier for this node.
   */
  id: string;

  /**
   * Visible label for this node.
   */
  label: string;

  /**
   * Optional helper text displayed below the label.
   * Associated via `aria-describedby`.
   */
  helperText?: string;

  /**
   * Optional tooltip text shown on hover (uses the Tooltip component).
   *
   * Cascade rule: when a disabled parent has a tooltip, all its
   * descendants display the parent's tooltip instead of their own.
   * When the parent is enabled, each node shows its own tooltip.
   */
  tooltip?: string;

  /**
   * Whether this node's checkbox is checked.
   * @default false
   */
  checked?: boolean;

  /**
   * Whether this node is in an indeterminate (mixed) state.
   * Used for parent nodes with partially-selected children.
   * @default false
   */
  indeterminate?: boolean;

  /**
   * Whether this node is disabled.
   *
   * Cascade rule: when set to `true`, **all descendants** are also
   * rendered as disabled regardless of their own `disabled` value.
   * You only need to set this on the ancestor that owns the lock.
   *
   * @default false
   */
  disabled?: boolean;

  /**
   * Whether this parent node is expanded (children visible).
   * Only relevant for nodes with children.
   * @default true
   */
  expanded?: boolean;

  /**
   * Child nodes. If present, this node is rendered as a parent
   * with expand/collapse disclosure.
   */
  children?: CheckboxTreeNode[];
}

/**
 * CheckboxTree component props.
 *
 * @since 0.6.0
 */
export interface CheckboxTreeProps {
  /**
   * Visible label for the tree. Used as the accessible name
   * for the tree role via `aria-labelledby`.
   */
  label: string;

  /**
   * Top-level tree nodes.
   */
  nodes: CheckboxTreeNode[];

  /**
   * Callback fired when a node's checkbox is toggled.
   * @param node - The node that was toggled
   * @param checked - The new checked state
   */
  onToggleNode?: (node: CheckboxTreeNode, checked: boolean) => void;

  /**
   * Callback fired when a parent node is expanded or collapsed.
   * @param node - The parent node
   * @param expanded - The new expanded state
   */
  onToggleExpanded?: (node: CheckboxTreeNode, expanded: boolean) => void;

  /**
   * Additional CSS class name(s).
   */
  className?: string;
}
