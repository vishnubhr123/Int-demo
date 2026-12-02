import { describe, it, expect } from 'vitest';
import { flattenTreeData } from './treeFilterUtils';

describe('flattenTreeData', () => {
  // ─── Empty / edge cases ────────────────────────────────────────────────

  it('returns empty array for empty input', () => {
    expect(flattenTreeData([], { childrenKey: 'children', labelKey: 'name' })).toEqual([]);
  });

  it('returns empty array when data is an empty array with nested structure', () => {
    const data = [{ name: 'Root', children: [] }];
    const result = flattenTreeData(data, { childrenKey: 'children', labelKey: 'name' });
    expect(result).toEqual([{ value: 'Root', path: ['Root'] }]);
  });

  // ─── Flat list (no children) ───────────────────────────────────────────

  it('handles flat list with no children', () => {
    const data = [
      { name: 'Item A', children: [] },
      { name: 'Item B', children: [] },
      { name: 'Item C' }, // children key missing entirely
    ];
    const result = flattenTreeData(data, { childrenKey: 'children', labelKey: 'name' });
    expect(result).toEqual([
      { value: 'Item A', path: ['Item A'] },
      { value: 'Item B', path: ['Item B'] },
      { value: 'Item C', path: ['Item C'] },
    ]);
  });

  // ─── Single level nesting ──────────────────────────────────────────────

  it('handles single level of nesting', () => {
    const data = [
      {
        name: 'Main Store',
        subInventories: [
          { name: 'Shelf A', subInventories: [] },
          { name: 'Shelf B', subInventories: [] },
        ],
      },
    ];
    const result = flattenTreeData(data, { childrenKey: 'subInventories', labelKey: 'name' });
    expect(result).toEqual([
      { value: 'Main Store', path: ['Main Store'] },
      { value: 'Shelf A', path: ['Main Store', 'Shelf A'] },
      { value: 'Shelf B', path: ['Main Store', 'Shelf B'] },
    ]);
  });

  // ─── Deep nesting (3+ levels) ─────────────────────────────────────────

  it('handles 3 levels of nesting', () => {
    const data = [
      {
        name: 'Building A',
        children: [
          {
            name: 'Floor 1',
            children: [
              { name: 'Room 101', children: [] },
              { name: 'Room 102', children: [] },
            ],
          },
        ],
      },
    ];
    const result = flattenTreeData(data, { childrenKey: 'children', labelKey: 'name' });
    expect(result).toEqual([
      { value: 'Building A', path: ['Building A'] },
      { value: 'Floor 1', path: ['Building A', 'Floor 1'] },
      { value: 'Room 101', path: ['Building A', 'Floor 1', 'Room 101'] },
      { value: 'Room 102', path: ['Building A', 'Floor 1', 'Room 102'] },
    ]);
  });

  it('handles 4 levels of nesting', () => {
    const data = [
      {
        name: 'Root',
        children: [{
          name: 'L1',
          children: [{
            name: 'L2',
            children: [{ name: 'L3', children: [] }],
          }],
        }],
      },
    ];
    const result = flattenTreeData(data, { childrenKey: 'children', labelKey: 'name' });
    expect(result).toEqual([
      { value: 'Root', path: ['Root'] },
      { value: 'L1', path: ['Root', 'L1'] },
      { value: 'L2', path: ['Root', 'L1', 'L2'] },
      { value: 'L3', path: ['Root', 'L1', 'L2', 'L3'] },
    ]);
  });

  // ─── Multiple root nodes ───────────────────────────────────────────────

  it('handles multiple root nodes with children', () => {
    const data = [
      {
        name: 'Main Store',
        subInventories: [{ name: 'Shelf A', subInventories: [] }],
      },
      {
        name: 'Warehouse',
        subInventories: [{ name: 'Bay 1', subInventories: [] }],
      },
    ];
    const result = flattenTreeData(data, { childrenKey: 'subInventories', labelKey: 'name' });
    expect(result).toEqual([
      { value: 'Main Store', path: ['Main Store'] },
      { value: 'Shelf A', path: ['Main Store', 'Shelf A'] },
      { value: 'Warehouse', path: ['Warehouse'] },
      { value: 'Bay 1', path: ['Warehouse', 'Bay 1'] },
    ]);
  });

  // ─── valueKey (separate value from label) ──────────────────────────────

  it('uses valueKey when provided — value comes from id, label from name', () => {
    const data = [
      {
        id: '100', name: 'Main Store',
        subInventories: [
          { id: '200', name: 'Shelf A', subInventories: [] },
        ],
      },
    ];
    const result = flattenTreeData(data, {
      childrenKey: 'subInventories',
      labelKey: 'name',
      valueKey: 'id',
    });
    expect(result).toEqual([
      { value: '100', path: ['Main Store'], label: 'Main Store' },
      { value: '200', path: ['Main Store', 'Shelf A'], label: 'Shelf A' },
    ]);
  });

  it('does not include label property when valueKey is omitted', () => {
    const data = [{ name: 'Item', children: [] }];
    const result = flattenTreeData(data, { childrenKey: 'children', labelKey: 'name' });
    expect(result[0]).toEqual({ value: 'Item', path: ['Item'] });
    expect(result[0]).not.toHaveProperty('label');
  });

  it('includes label property only when valueKey is provided', () => {
    const data = [{ id: '1', name: 'Item', children: [] }];
    const result = flattenTreeData(data, { childrenKey: 'children', labelKey: 'name', valueKey: 'id' });
    expect(result[0]).toHaveProperty('label', 'Item');
  });

  // ─── Different childrenKey names ───────────────────────────────────────

  it('works with "subProjects" as childrenKey', () => {
    const data = [
      {
        name: 'Project Alpha',
        subProjects: [
          { name: 'Phase 1', subProjects: [] },
          { name: 'Phase 2', subProjects: [] },
        ],
      },
    ];
    const result = flattenTreeData(data, { childrenKey: 'subProjects', labelKey: 'name' });
    expect(result).toEqual([
      { value: 'Project Alpha', path: ['Project Alpha'] },
      { value: 'Phase 1', path: ['Project Alpha', 'Phase 1'] },
      { value: 'Phase 2', path: ['Project Alpha', 'Phase 2'] },
    ]);
  });

  it('works with "items" as childrenKey', () => {
    const data = [
      { title: 'Category', items: [{ title: 'Sub', items: [] }] },
    ];
    const result = flattenTreeData(data, { childrenKey: 'items', labelKey: 'title' });
    expect(result).toEqual([
      { value: 'Category', path: ['Category'] },
      { value: 'Sub', path: ['Category', 'Sub'] },
    ]);
  });

  // ─── Different labelKey names ──────────────────────────────────────────

  it('works with "title" as labelKey', () => {
    const data = [
      { title: 'Root', children: [{ title: 'Child', children: [] }] },
    ];
    const result = flattenTreeData(data, { childrenKey: 'children', labelKey: 'title' });
    expect(result).toEqual([
      { value: 'Root', path: ['Root'] },
      { value: 'Child', path: ['Root', 'Child'] },
    ]);
  });

  it('works with "label" as labelKey', () => {
    const data = [{ label: 'Node A', nodes: [] }];
    const result = flattenTreeData(data, { childrenKey: 'nodes', labelKey: 'label' });
    expect(result).toEqual([{ value: 'Node A', path: ['Node A'] }]);
  });

  // ─── Numeric values ────────────────────────────────────────────────────

  it('converts numeric id values to strings', () => {
    const data = [
      { id: 1, name: 'Root', children: [{ id: 2, name: 'Child', children: [] }] },
    ];
    const result = flattenTreeData(data, { childrenKey: 'children', labelKey: 'name', valueKey: 'id' });
    expect(result).toEqual([
      { value: '1', path: ['Root'], label: 'Root' },
      { value: '2', path: ['Root', 'Child'], label: 'Child' },
    ]);
  });

  it('converts numeric label values to strings in path', () => {
    const data = [{ name: 123, children: [] }];
    const result = flattenTreeData(data as any, { childrenKey: 'children', labelKey: 'name' });
    expect(result).toEqual([{ value: '123', path: ['123'] }]);
  });

  // ─── Null / undefined values ───────────────────────────────────────────

  it('handles null labelKey value gracefully', () => {
    const data = [{ name: null, children: [] }];
    const result = flattenTreeData(data as any, { childrenKey: 'children', labelKey: 'name' });
    expect(result).toEqual([{ value: '', path: [''] }]);
  });

  it('handles undefined labelKey value gracefully', () => {
    const data = [{ children: [] }]; // 'name' key doesn't exist
    const result = flattenTreeData(data as any, { childrenKey: 'children', labelKey: 'name' });
    expect(result).toEqual([{ value: '', path: [''] }]);
  });

  it('handles null valueKey value gracefully', () => {
    const data = [{ id: null, name: 'Test', children: [] }];
    const result = flattenTreeData(data as any, { childrenKey: 'children', labelKey: 'name', valueKey: 'id' });
    expect(result).toEqual([{ value: '', path: ['Test'], label: 'Test' }]);
  });

  it('handles undefined valueKey value gracefully', () => {
    const data = [{ name: 'Test', children: [] }]; // 'id' doesn't exist
    const result = flattenTreeData(data as any, { childrenKey: 'children', labelKey: 'name', valueKey: 'id' });
    expect(result).toEqual([{ value: '', path: ['Test'], label: 'Test' }]);
  });

  // ─── Children key missing on some nodes ────────────────────────────────

  it('handles nodes where childrenKey is undefined (leaf nodes)', () => {
    const data = [
      {
        name: 'Parent',
        children: [
          { name: 'Leaf' }, // no 'children' key at all
        ],
      },
    ];
    const result = flattenTreeData(data, { childrenKey: 'children', labelKey: 'name' });
    expect(result).toEqual([
      { value: 'Parent', path: ['Parent'] },
      { value: 'Leaf', path: ['Parent', 'Leaf'] },
    ]);
  });

  it('handles nodes where childrenKey is null', () => {
    const data = [
      { name: 'Parent', children: [{ name: 'Leaf', children: null }] },
    ];
    const result = flattenTreeData(data as any, { childrenKey: 'children', labelKey: 'name' });
    expect(result).toEqual([
      { value: 'Parent', path: ['Parent'] },
      { value: 'Leaf', path: ['Parent', 'Leaf'] },
    ]);
  });

  // ─── Preserves order ───────────────────────────────────────────────────

  it('preserves depth-first traversal order', () => {
    const data = [
      {
        name: 'A',
        children: [
          { name: 'A1', children: [{ name: 'A1a', children: [] }] },
          { name: 'A2', children: [] },
        ],
      },
      { name: 'B', children: [] },
    ];
    const result = flattenTreeData(data, { childrenKey: 'children', labelKey: 'name' });
    const values = result.map((n) => n.value);
    expect(values).toEqual(['A', 'A1', 'A1a', 'A2', 'B']);
  });

  // ─── Real-world Hybrent inventory structure ────────────────────────────

  it('handles Hybrent inventory API shape', () => {
    const apiData = [
      {
        id: '1', name: 'Main Store', facility_id: '10', subInventories: [
          { id: '2', name: 'Shelf A', facility_id: '10', subInventories: [] },
          {
            id: '3', name: 'Supply Room', facility_id: '10', subInventories: [
              { id: '4', name: 'Bin 1', facility_id: '10', subInventories: [] },
              { id: '5', name: 'Bin 2', facility_id: '10', subInventories: [] },
            ],
          },
        ],
      },
      {
        id: '6', name: 'Warehouse', facility_id: '10', subInventories: [
          { id: '7', name: 'Bay 1', facility_id: '10', subInventories: [] },
        ],
      },
    ];

    const result = flattenTreeData(apiData, {
      childrenKey: 'subInventories',
      labelKey: 'name',
    });

    expect(result).toEqual([
      { value: 'Main Store', path: ['Main Store'] },
      { value: 'Shelf A', path: ['Main Store', 'Shelf A'] },
      { value: 'Supply Room', path: ['Main Store', 'Supply Room'] },
      { value: 'Bin 1', path: ['Main Store', 'Supply Room', 'Bin 1'] },
      { value: 'Bin 2', path: ['Main Store', 'Supply Room', 'Bin 2'] },
      { value: 'Warehouse', path: ['Warehouse'] },
      { value: 'Bay 1', path: ['Warehouse', 'Bay 1'] },
    ]);
  });

  it('handles Hybrent inventory with valueKey=id', () => {
    const apiData = [
      {
        id: '1', name: 'Main Store', subInventories: [
          { id: '2', name: 'Shelf A', subInventories: [] },
        ],
      },
    ];

    const result = flattenTreeData(apiData, {
      childrenKey: 'subInventories',
      labelKey: 'name',
      valueKey: 'id',
    });

    expect(result).toEqual([
      { value: '1', path: ['Main Store'], label: 'Main Store' },
      { value: '2', path: ['Main Store', 'Shelf A'], label: 'Shelf A' },
    ]);
  });

  // ─── Large dataset (performance sanity) ────────────────────────────────

  it('handles 500+ nodes without error', () => {
    const data = Array.from({ length: 50 }, (_, i) => ({
      name: `Root ${i}`,
      children: Array.from({ length: 10 }, (_, j) => ({
        name: `Child ${i}-${j}`,
        children: [],
      })),
    }));

    const result = flattenTreeData(data, { childrenKey: 'children', labelKey: 'name' });
    // 50 roots + 500 children = 550
    expect(result).toHaveLength(550);
    expect(result[0]).toEqual({ value: 'Root 0', path: ['Root 0'] });
    expect(result[1]).toEqual({ value: 'Child 0-0', path: ['Root 0', 'Child 0-0'] });
  });
});
