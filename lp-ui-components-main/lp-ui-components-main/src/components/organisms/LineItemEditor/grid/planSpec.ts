import type { ResolvedColumn, SemanticsConfig } from '../schema';
import type { LineItemGridPlanColumn, LineItemGridPlanMerge, LineItemGridPlanSpec } from './columnPlan';

/**
 * Build the line-item grid planner's spec from a resolved field schema and its semantics.
 *
 * Every column fact comes from the schema; ordering and eviction come from `semantics.layout`, falling back to
 * schema-derived defaults so a custom schema needs nothing beyond its field descriptors:
 * - small-view order: schema order;
 * - pop-in order: every column except the flex and attention columns, rightmost first;
 * - stack order: the attention column;
 * - chip order: schema order without the flex column;
 * - merged floor: the sum of the members' floors.
 *
 * @throws Error when a layout hint names a field that is not in the schema.
 * @since 0.2.32
 */
export function buildPlanSpec(
  columns: ReadonlyArray<ResolvedColumn>,
  semantics: SemanticsConfig = {},
): LineItemGridPlanSpec {
  const known = new Set(columns.map((column) => column.id));
  const check = (ids: ReadonlyArray<string>, hint: string): string[] => {
    for (const id of ids) {
      if (!known.has(id)) throw new Error(`LineItemEditor: layout.${hint} references unknown field id "${id}".`);
    }
    return [...ids];
  };
  const layout = semantics.layout ?? {};
  const flexId = columns.find((column) => column.flex)?.id ?? columns[0]?.id ?? '';
  const attention = semantics.attentionField ?? columns.find((column) => column.role === 'subtotalSource')?.id;
  const bumpId = semantics.derivedCheck ? attention : undefined;

  const planColumns: LineItemGridPlanColumn[] = columns.map((column) => ({
    id: column.id,
    declaredWidth: column.width,
    floor: column.floor,
    shortFloor: column.shortFloor,
    ...(column.smallFloor !== undefined && { smallFloor: column.smallFloor }),
    ...(column.optional && { optional: true }),
    ...(column.id === bumpId && { mismatchBump: true }),
  }));

  const nonFlex = columns.map((column) => column.id).filter((id) => id !== flexId);
  const pop = layout.pop ? check(layout.pop, 'pop') : nonFlex.filter((id) => id !== attention).reverse();
  const defaultStack = attention && attention !== flexId ? [attention] : [];
  const stack = layout.stack ? check(layout.stack, 'stack') : defaultStack;

  const pairs: Record<string, string> = {};
  for (const [left, right] of layout.pairs ?? []) {
    check([left, right], 'pairs');
    pairs[left] = right;
    pairs[right] = left;
  }

  const floorOf = (id: string): number => columns.find((column) => column.id === id)?.floor ?? 0;
  const merges: LineItemGridPlanMerge[] = (semantics.mergeFields ?? []).map((group) => {
    const [primary, ...members] = check(group, 'mergeFields');
    const floors = layout.mergeFloors?.[primary];
    const summed = group.reduce((sum, id) => sum + floorOf(id), 0);
    return { primary, members, floor: floors?.floor ?? summed, smallFloor: floors?.smallFloor ?? summed };
  });

  return {
    columns: planColumns,
    smallOrder: layout.smallOrder ? check(layout.smallOrder, 'smallOrder') : columns.map((column) => column.id),
    flexId,
    ...(layout.surplusSharer && { surplusSharer: check([layout.surplusSharer], 'surplusSharer')[0] }),
    pop,
    stack,
    pairs,
    chipOrder: layout.chipOrder ? check(layout.chipOrder, 'chipOrder') : nonFlex,
    merges,
    ...(layout.boundaryFloor !== undefined && { boundaryFloor: layout.boundaryFloor }),
    ...(layout.record && {
      record: { ...layout.record, bands: layout.record.bands.map((band) => check(band, 'record.bands')) },
    }),
  };
}
