import React, { useEffect, useId, useRef } from 'react';
import type { CheckboxTreeNode, CheckboxTreeProps } from './types';
import { Icon } from '../../atoms/Icon';
import { Tooltip } from '../Tooltip';


const CHECKBOX_TREE_STYLES = `
.lp-checkbox-tree {
  display: grid;
  gap: 4px;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  color: var(--lp-color-text, #31374a);
  font-size: 14px;
  font-weight: 400;
}

/* ─── Legend ─── */
.lp-checkbox-tree__legend {
  font-size: 14px;
  font-weight: 600;
  color: var(--lp-color-text, #31374a);
  margin: 0 0 4px;
}

/* ─── Tree lists ─── */
.lp-checkbox-tree__root,
.lp-checkbox-tree__group {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 8px;
}
.lp-checkbox-tree__group {
  margin-top: 4px;
  padding-left: 16px;
  margin-left: 10px;
  border-left: 2px solid var(--lp-color-border, #e3e6ed);
}

/* ─── Tree item row ─── */
.lp-checkbox-tree__row {
  display: grid;
  grid-template-columns: 20px auto;
  align-items: center;
  gap: 4px;
}

/* ─── Disclosure button ─── */
.lp-checkbox-tree__disclosure {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  margin: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  border-radius: var(--lp-radius, 6px);
  color: var(--lp-color-text-muted, #525b75);
  transition: color 150ms ease;
}
.lp-checkbox-tree__disclosure:hover {
  color: var(--lp-color-text, #31374a);
}
.lp-checkbox-tree__disclosure:focus-visible {
  outline: 2px solid var(--lp-color-input-focus-ring, #005390);
  outline-offset: 1px;
}
.lp-checkbox-tree__disclosure-placeholder {
  display: inline-flex;
  width: 20px;
  height: 20px;
}

/* ─── Label row ─── */
.lp-checkbox-tree__label {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  cursor: pointer;
  min-height: 20px;
}
.lp-checkbox-tree__label--disabled {
  cursor: not-allowed;
  color: var(--lp-color-input-disabled-text, #8a94ad);
}

/* ─── Visually hidden native input ─── */
.lp-checkbox-tree__input {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

/* ─── Indicator ─── */
.lp-checkbox-tree__indicator {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  min-width: 16px;
  border-radius: 4px;
  border: 1px solid var(--lp-color-control-off-border, #9fa6bc);
  background: var(--lp-color-surface, #ffffff);
  transition: background 150ms ease, border-color 150ms ease;
  flex-shrink: 0;
}
.lp-checkbox-tree__indicator--active {
  border-color: var(--lp-color-control-selected, #23890b);
  background: var(--lp-color-control-selected, #23890b);
}
.lp-checkbox-tree__indicator--disabled {
  border-color: var(--lp-color-input-disabled-text, #8a94ad);
  background: var(--lp-color-input-disabled-bg, #f5f7fa);
}
.lp-checkbox-tree__indicator--disabled.lp-checkbox-tree__indicator--active {
  background: var(--lp-color-input-disabled-text, #8a94ad);
}

/* ─── Focus ring ─── */
.lp-checkbox-tree__input:focus-visible + .lp-checkbox-tree__label .lp-checkbox-tree__indicator {
  box-shadow: 0 0 0 4px var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
  outline: none;
}

/* ─── Glyph ─── */
.lp-checkbox-tree__glyph {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 150ms ease;
}
.lp-checkbox-tree__glyph--visible {
  opacity: 1;
}

/* ─── Text ─── */
.lp-checkbox-tree__text-wrap {
  display: grid;
  gap: 0;
  line-height: 1.25;
}
.lp-checkbox-tree__text {
  line-height: 1.25;
}
.lp-checkbox-tree__text--parent {
  font-weight: 700;
}
.lp-checkbox-tree__helper {
  color: var(--lp-color-text-muted, #525b75);
  font-size: 12px;
  font-weight: 400;
  line-height: 1.3;
  margin-top: 2px;
}
.lp-checkbox-tree__label--disabled .lp-checkbox-tree__helper {
  color: var(--lp-color-input-disabled-text, #8a94ad);
}
`;

/**
 * Internal checkbox input with indeterminate DOM property support.
 */
function TreeCheckboxInput({
  name,
  node,
  describedBy,
  onToggleNode,
}: {
  name: string;
  node: CheckboxTreeNode;
  describedBy?: string;
  onToggleNode?: (node: CheckboxTreeNode, checked: boolean) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.indeterminate = Boolean(node.indeterminate);
    }
  }, [node.indeterminate]);

  return (
    <input
      ref={inputRef}
      className="lp-checkbox-tree__input"
      type="checkbox"
      name={name}
      value={node.id}
      checked={Boolean(node.checked)}
      disabled={node.disabled}
      aria-describedby={describedBy}
      onChange={(event) => onToggleNode?.(node, event.currentTarget.checked)}
    />
  );
}

/** Renders the checkbox indicator glyph (check or minus icon). */
function TreeIndicatorGlyph({ isActive, indeterminate }: { isActive: boolean; indeterminate?: boolean }) {
  const iconName = indeterminate ? 'minus' : 'check';
  const visible = indeterminate ? isActive : isActive && !indeterminate;
  return (
    <span className={`lp-checkbox-tree__glyph ${visible ? 'lp-checkbox-tree__glyph--visible' : ''}`}>
      <Icon name={iconName} size="sm" color="#ffffff" />
    </span>
  );
}

/** Renders the disclosure toggle or placeholder for a tree node. */
function TreeDisclosure({
  hasChildren,
  expanded,
  label,
  onToggle,
}: {
  hasChildren: boolean;
  expanded: boolean;
  label: string;
  onToggle: () => void;
}) {
  if (!hasChildren) {
    return <span className="lp-checkbox-tree__disclosure-placeholder" aria-hidden="true" />;
  }
  return (
    <button
      className="lp-checkbox-tree__disclosure"
      type="button"
      aria-label={`${expanded ? 'Collapse' : 'Expand'} ${label}`}
      onClick={onToggle}
    >
      <Icon name={expanded ? 'chevron-down' : 'chevron-right'} size="sm" />
    </button>
  );
}

/** Renders the label text content — either plain text or text with helper. */
function TreeLabelContent({
  label,
  helperText,
  helperId,
  isParent,
}: {
  label: string;
  helperText?: string;
  helperId?: string;
  isParent: boolean;
}) {
  const textClass = `lp-checkbox-tree__text${isParent ? ' lp-checkbox-tree__text--parent' : ''}`;
  if (helperText) {
    return (
      <span className="lp-checkbox-tree__text-wrap">
        <span className={textClass}>{label}</span>
        <span id={helperId} className="lp-checkbox-tree__helper">
          {helperText}
        </span>
      </span>
    );
  }
  return <span className={textClass}>{label}</span>;
}

/** Renders a single tree node item. */
function TreeNodeItem({
  node,
  name,
  level,
  parentDisabled,
  parentTooltip,
  onToggleNode,
  onToggleExpanded,
}: {
  node: CheckboxTreeNode;
  name: string;
  level: number;
  parentDisabled?: boolean;
  parentTooltip?: string;
  onToggleNode?: (node: CheckboxTreeNode, checked: boolean) => void;
  onToggleExpanded?: (node: CheckboxTreeNode, expanded: boolean) => void;
}) {
  const hasChildren = Boolean(node.children?.length);
  const expanded = hasChildren ? node.expanded !== false : false;
  const helperId = node.helperText ? `${name}-${node.id}-helper` : undefined;
  const isActive = Boolean(node.checked || node.indeterminate);

  // Cascade disabled: if parent is disabled, child is disabled
  const isDisabled = Boolean(node.disabled || parentDisabled);

  // Cascade tooltip: parent tooltip takes priority when parent is disabled
  const effectiveTooltip = parentDisabled && parentTooltip ? parentTooltip : (node.tooltip || parentTooltip);

  const indicatorClasses = [
    'lp-checkbox-tree__indicator',
    isActive ? 'lp-checkbox-tree__indicator--active' : '',
    isDisabled ? 'lp-checkbox-tree__indicator--disabled' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const labelClasses = [
    'lp-checkbox-tree__label',
    isDisabled ? 'lp-checkbox-tree__label--disabled' : '',
  ]
    .filter(Boolean)
    .join(' ');

  // For the cascaded node passed to the input/callbacks, override disabled
  const effectiveNode = isDisabled !== Boolean(node.disabled)
    ? { ...node, disabled: isDisabled }
    : node;

  const labelElement = (
    <label className={labelClasses}>
      <TreeCheckboxInput name={name} node={effectiveNode} describedBy={helperId} onToggleNode={onToggleNode} />
      <span className={indicatorClasses} aria-hidden="true">
        <TreeIndicatorGlyph isActive={isActive} indeterminate={node.indeterminate} />
      </span>
      <TreeLabelContent
        label={node.label}
        helperText={node.helperText}
        helperId={helperId}
        isParent={hasChildren}
      />
    </label>
  );

  return (
    <li
      key={node.id}
      role="treeitem"
      aria-level={level}
      aria-expanded={hasChildren ? expanded : undefined}
      aria-checked={node.indeterminate ? 'mixed' : Boolean(node.checked)}
    >
      <div className="lp-checkbox-tree__row">
        <TreeDisclosure
          hasChildren={hasChildren}
          expanded={expanded}
          label={node.label}
          onToggle={() => onToggleExpanded?.(node, !expanded)}
        />
        {effectiveTooltip ? (
          <Tooltip content={effectiveTooltip} placement="top">
            {labelElement}
          </Tooltip>
        ) : (
          labelElement
        )}
      </div>
      {hasChildren && expanded && (
        <ul className="lp-checkbox-tree__group" role="group">
          <CheckboxTreeItems
            nodes={node.children ?? []}
            name={name}
            level={level + 1}
            parentDisabled={isDisabled}
            parentTooltip={isDisabled ? (node.tooltip || parentTooltip) : undefined}
            onToggleNode={onToggleNode}
            onToggleExpanded={onToggleExpanded}
          />
        </ul>
      )}
    </li>
  );
}

/**
 * Renders the list of tree items recursively.
 */
function CheckboxTreeItems({
  nodes,
  name,
  level,
  parentDisabled,
  parentTooltip,
  onToggleNode,
  onToggleExpanded,
}: {
  nodes: CheckboxTreeNode[];
  name: string;
  level: number;
  parentDisabled?: boolean;
  parentTooltip?: string;
  onToggleNode?: (node: CheckboxTreeNode, checked: boolean) => void;
  onToggleExpanded?: (node: CheckboxTreeNode, expanded: boolean) => void;
}) {
  return (
    <>
      {nodes.map((node) => (
        <TreeNodeItem
          key={node.id}
          node={node}
          name={name}
          level={level}
          parentDisabled={parentDisabled}
          parentTooltip={parentTooltip}
          onToggleNode={onToggleNode}
          onToggleExpanded={onToggleExpanded}
        />
      ))}
    </>
  );
}

/**
 * CheckboxTree — Hierarchical multi-select with parent/child state derivation.
 *
 * Presents a tree of checkboxes where parent nodes summarize child selections
 * with checked, unchecked, or indeterminate (mixed) states. Supports up to
 * three levels of depth for permissions, categories, or nested settings.
 *
 * State management is the consumer's responsibility — the component is fully
 * controlled. Use the `onToggleNode` and `onToggleExpanded` callbacks to update
 * your state, including parent state derivation from children.
 *
 * **Disabled cascade:** Set `disabled: true` on any node to disable it and all
 * its descendants. Children inherit the disabled state at render time — you only
 * need to mark the ancestor that owns the lock.
 *
 * **Tooltip cascade:** Set `tooltip` on any node to show a hover tooltip. When a
 * disabled parent has a tooltip, all its descendants show the parent's tooltip
 * (overriding their own). When the parent is enabled, children show their own.
 *
 * @example
 * ```tsx
 * <CheckboxTree
 *   label="Permissions"
 *   nodes={[
 *     { id: 'billing', label: 'Billing', disabled: true,
 *       tooltip: 'Not included in your plan', children: [
 *       { id: 'invoices', label: 'Invoices' },
 *       { id: 'payments', label: 'Payments' },
 *     ]},
 *     { id: 'settings', label: 'Settings', children: [
 *       { id: 'general', label: 'General', checked: true },
 *       { id: 'security', label: 'Security', tooltip: 'Configure 2FA' },
 *     ]},
 *   ]}
 *   onToggleNode={(node, checked) => updateState(node.id, checked)}
 *   onToggleExpanded={(node, expanded) => toggleExpand(node.id, expanded)}
 * />
 * ```
 *
 * @since 0.6.0
 */
export const CheckboxTree: React.FC<CheckboxTreeProps> = ({
  label,
  nodes,
  onToggleNode,
  onToggleExpanded,
  className = '',
}) => {
  const id = useId();
  const labelId = `${id}-tree-label`;

  const containerClasses = ['lp-checkbox-tree', className].filter(Boolean).join(' ');

  return (
    <>
      <style>{CHECKBOX_TREE_STYLES}</style>
      <div className={containerClasses}>
        <p className="lp-checkbox-tree__legend" id={labelId}>
          {label}
        </p>
        <ul className="lp-checkbox-tree__root" role="tree" aria-labelledby={labelId}>
          <CheckboxTreeItems
            nodes={nodes}
            name={id}
            level={1}
            onToggleNode={onToggleNode}
            onToggleExpanded={onToggleExpanded}
          />
        </ul>
      </div>
    </>
  );
};

CheckboxTree.displayName = 'LPCheckboxTree';
