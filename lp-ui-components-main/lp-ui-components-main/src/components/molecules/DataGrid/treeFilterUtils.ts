import type { TreeFilterNode } from './types';

/**
 * Options for `flattenTreeData`.
 *
 * @since 0.14.0
 */
export interface FlattenTreeOptions {
  /**
   * Key in each node object that holds the child array.
   * @example "subInventories", "subProjects", "children"
   */
  childrenKey: string;

  /**
   * Key or function used as the display label in the tree filter.
   * This is what appears in the filter UI.
   *
   * - String: reads `node[labelKey]` directly.
   * - Function: receives the raw node and returns a computed label string.
   *   Use this when the label is composed from multiple fields.
   *
   * @example "name"
   * @example (node) => `${node.name} (${node.code})`
   */
  labelKey: string | ((node: Record<string, unknown>) => string);

  /**
   * Key used as the filter value (what gets matched against cell data).
   * If omitted, defaults to the resolved label.
   *
   * Use this when the cell data contains IDs or codes rather than display names.
   * @example "id", "code", "name"
   */
  valueKey?: string;
}

/**
 * Recursively flattens a nested tree structure into a flat `TreeFilterNode[]`
 * suitable for the DataGrid tree filter.
 *
 * Handles any recursive shape like:
 * ```ts
 * { id: 1, name: "Main Store", subInventories: [
 *   { id: 2, name: "Shelf A", subInventories: [] },
 *   { id: 3, name: "Shelf B", subInventories: [
 *     { id: 4, name: "Bin 1", subInventories: [] },
 *   ]},
 * ]}
 * ```
 *
 * **Usage:**
 * ```ts
 * import { flattenTreeData } from '@procurementpartners/lp-ui-components';
 *
 * // Value = name (matches cell data), label = name (shown in tree)
 * const nodes = flattenTreeData(inventoryData, {
 *   childrenKey: 'subInventories',
 *   labelKey: 'name',
 * });
 *
 * // Value = id (matches cell data), label = name (shown in tree)
 * const nodes = flattenTreeData(projectData, {
 *   childrenKey: 'subProjects',
 *   labelKey: 'name',
 *   valueKey: 'id',
 * });
 *
 * // Composite label from multiple fields
 * const nodes = flattenTreeData(facilityData, {
 *   childrenKey: 'children',
 *   labelKey: (node) => `${node.name} (${node.code})`,
 *   valueKey: 'id',
 * });
 * ```
 *
 * @param data - The root-level array of nested tree nodes from the API.
 * @param options - Configuration for which keys to read.
 * @returns A flat array of `TreeFilterNode` with computed paths.
 *
 * @since 0.14.0
 */
export function flattenTreeData(
  data: Record<string, unknown>[],
  options: FlattenTreeOptions,
): TreeFilterNode[] {
  const { childrenKey, labelKey, valueKey } = options;
  const resolveLabel = typeof labelKey === 'function'
    ? labelKey
    : (node: Record<string, unknown>) => {
        const raw = node[labelKey];
        if (raw == null) return '';
        if (typeof raw === 'object') return '';
        return String(raw);
      };
  const result: TreeFilterNode[] = [];

  function walk(nodes: Record<string, unknown>[], parentPath: string[]): void {
    for (const node of nodes) {
      const label = resolveLabel(node);
      const rawValue = valueKey ? node[valueKey] : undefined;
      let value: string;
      if (valueKey) {
        if (rawValue == null) value = '';
        else if (typeof rawValue === 'object') value = '';
        else value = String(rawValue);
      } else {
        value = label;
      }
      const currentPath = [...parentPath, label];

      result.push({ value, path: currentPath, ...(valueKey ? { label } : {}) });

      const children = node[childrenKey] as Record<string, unknown>[] | undefined;
      if (children?.length) {
        walk(children, currentPath);
      }
    }
  }

  walk(data, []);
  return result;
}
