/**
 * Line-item grid continuum: the pure, schema-driven solver.
 *
 * Given the inline size a line-item grid actually has, decide which columns stay tabular, which pop into the band
 * under the flex (description) column, how wide each is, and how tall a row becomes, without ever hiding a value the
 * reviewer still has to act on. The solver is pure: no DOM, no AG Grid, no measurement. The host measures the container
 * and applies the plan; the consumer decides what counts as outstanding work and passes that set in.
 *
 * The solver does not know any field names. Everything column-specific (declared widths, floors, which columns pop
 * first, which pair up, which merge) arrives in a {@link LineItemGridPlanSpec}, built from the field schema by
 * `buildPlanSpec` or supplied directly. The invoice preset reproduces the design-system golden plans exactly.
 *
 * Degradation ladder (information loss increases downward):
 *
 * - R0 declared: the declared column widths fit.
 * - R1 floors: every column at its measured floor.
 * - R2 short headers: header-bound floors give way to value-bound ones ("Unit Price" becomes "Price").
 * - R3 merged: merge groups (Qty and UOM) share one column. Below the boundary only.
 * - R4 one action: the row's two controls collapse to one.
 * - R5 pop-in: clean expendable columns move into the band under the flex column, most expendable first.
 * - R6 stacked: the remaining columns follow. Vertical growth only; nothing scrolls sideways.
 *
 * The boundary between the default presentation and the small view is the width at which the default's own unmerged
 * floor fits. Above it the grid keeps its header row, its selection column and its trailing actions column. Below it
 * the continuum takes over.
 *
 * Transcribed from the design-system line-item column plan, then generalized to take its column facts from a spec.
 *
 * @since 0.2.32
 */

/** Fixed identifiers of the columns the grid itself owns. */
import type { RecordLayoutHint } from '../schema';

export const LINE_ITEM_GRID_SELECT = 'select';
export const LINE_ITEM_GRID_LINE = 'line';
export const LINE_ITEM_GRID_ACTIONS = 'actions';

/** Header vocabulary in force: the full names, or the short names rung R2 buys width with. */
export type LineItemGridHeaderMode = 'long' | 'short';

/** Rung of the degradation ladder a plan landed on. */
export type LineItemGridRung =
  | 'R0 · declared'
  | 'R1 · floors'
  | 'R2 · short headers'
  | 'R3 · Qty·UOM merged'
  | 'R4 · one action'
  | 'R5 · pop-in'
  | 'R6 · stacked';

/** Presentation switches the host may set. All default to on. */
export interface LineItemGridPlanOptions {
  /** Below the pop-in rung, stack the remaining columns into the band instead of scrolling sideways. */
  stack: boolean;
  /** Below the boundary, label every field and drop the header row (the small view). */
  labels: boolean;
  /** Offer row selection: a 44 px column above the boundary, a box in the line gutter below it. */
  selection: boolean;
}

/** What the solver needs to know about one data column. */
export interface LineItemGridPlanColumn {
  /** Schema field id. */
  id: string;
  /** Declared width, used while everything fits (rung R0). */
  declaredWidth: number;
  /** Header-bound floor: header text plus padding and the menu affordance. */
  floor: number;
  /** Value-bound floor, used once short headers are in force. */
  shortFloor: number;
  /** Absolute floor below the boundary. When omitted, the floor loses 4 px of cell padding there. */
  smallFloor?: number;
  /** When true the column exists only while some row carries a value (named in `present`). */
  optional?: boolean;
  /** When true the column gains {@link LineItemGridRowMetrics.mismatchBump} px while a line fails its check. */
  mismatchBump?: boolean;
}

/** A group of columns that share one cell at tight widths (Qty and UOM). */
export interface LineItemGridPlanMerge {
  /** The column that stays and shows the whole group. */
  primary: string;
  /** Columns folded into the primary. */
  members: string[];
  /** Primary's floor while merged, above the boundary. */
  floor: number;
  /** Primary's floor while merged, below the boundary. */
  smallFloor: number;
}

/** Everything column-specific the solver needs. Built from the field schema or supplied by the host. */
export interface LineItemGridPlanSpec {
  /** Data columns in the default (above-boundary) order. */
  columns: LineItemGridPlanColumn[];
  /** Data column order below the boundary. */
  smallOrder: string[];
  /** The column that absorbs surplus width and carries the band under it. */
  flexId: string;
  /** Column that shares a third of the surplus with the flex column while everything is declared. */
  surplusSharer?: string;
  /** R5 eviction order, most expendable first. A column carrying work is vetoed here. */
  pop: string[];
  /** Further R6 eviction order after the pop columns. Never vetoed. */
  stack: string[];
  /** Columns that leave the table together, and never while the other carries work. */
  pairs: Record<string, string>;
  /** Display order of the chips in the band; fixed across tiers. */
  chipOrder: string[];
  /** Merge groups, applied together at rung R3. */
  merges: LineItemGridPlanMerge[];
  /** Fixed small-view boundary (px). @default {@link lineItemGridDefaultFloor} of the shown columns @since 0.2.34 */
  boundaryFloor?: number;
  /** Fixed reading-order record for the labelled small view. @since 0.2.34 */
  record?: RecordLayoutHint;
}

/** Everything the solver needs to plan one width. Derived facts come from the consumer, never from the DOM. */
export interface LineItemGridPlanInput {
  /** Column facts. */
  spec: LineItemGridPlanSpec;
  /** The grid container's inline size in CSS pixels, as the host measured it. */
  containerWidth: number;
  /** Width reserved for AG Grid's own vertical scrollbar. Zero for an auto-height grid. */
  scrollGutter?: number;
  /** Field ids that carry outstanding work anywhere. A column carrying work is never evicted before a clean one. */
  work: Iterable<string>;
  /** Whether any live line fails its arithmetic check. */
  mismatch: boolean;
  /** Ids of optional columns that currently exist (some row has a value). */
  present?: Iterable<string>;
  /** Presentation switches; omitted keys default to on. */
  options?: Partial<LineItemGridPlanOptions>;
}

/** Where a column is pinned in the residual tier. */
export type LineItemGridPin = 'left' | 'right';

/** The plan for one width: what the host applies to the grid, and what it tells the renderers. */
export interface LineItemGridColumnPlan {
  /** The container width the plan was solved for. */
  W: number;
  /** True when the labelled small view uses the fixed reading-order record (`spec.record`). @since 0.2.34 */
  record?: boolean;
  /** Human-readable tier: the rung plus what it means. */
  tier: string;
  /** Rung of the ladder. */
  rung: LineItemGridRung;
  /** True above the boundary: the default presentation is in force. */
  dsDefault: boolean;
  /** True when every field wears its own label and there is no header row. */
  labelled: boolean;
  /** True when the row's controls ride in the line gutter instead of a trailing column. */
  gutterActions: boolean;
  /** True only when the protected column set alone exceeds the width and the grid must scroll sideways. */
  residual: boolean;
  /** Header vocabulary in force. */
  headers: LineItemGridHeaderMode;
  /** True when merge groups share a column. */
  merged: boolean;
  /** Width of the actions column (or gutter stack) the plan budgeted. */
  actionsW: number;
  /** Sum of the visible columns' widths at their planned sizes. */
  need: number;
  /** Columns that stay tabular, in the plan's display order. */
  visible: string[];
  /** Columns that moved into the band, in chip display order. */
  chips: string[];
  /** The chips grouped into the lines they wrap onto; one row of the band per entry. */
  chipLines: string[][];
  /** Planned width per column before surplus distribution; chips are sized from these too. */
  widths: Record<string, number>;
  /** Widths after the surplus went to the flex column. What the host applies. */
  applied: Record<string, number>;
  /** The flex column's applied width, or its floor in the residual tier. */
  descW: number;
  /** Width available to the band under the flex column. */
  chipStripW: number;
  /** Row height in CSS pixels. */
  rowHeight: number;
  /** Number of band lines. */
  lines: number;
  /** Pin map for the residual tier; empty below the boundary. */
  pins: Partial<Record<string, LineItemGridPin>>;
  /** Column display order for this width. */
  order: string[];
  /** The work set the plan honoured. */
  work: string[];
  /** The mismatch flag the plan used. */
  mismatch: boolean;
  /** The optional columns that exist in this plan. */
  present: string[];
  /** Normalized presentation options; returned plans bind hysteresis to the same configuration. */
  options?: LineItemGridPlanOptions;
}

/** Declared widths of the columns the grid owns. */
export const lineItemGridOwnedDeclaredWidths = {
  select: 44,
  line: 72,
  actions: 140,
} as const;

/** Measured floors of the columns the grid owns. */
export const lineItemGridOwnedFloors = {
  select: 44,
  line: 44,
  lineSmall: 40,
  actionsTwo: 104,
  actionsOne: 64,
  actionsOneSmall: 40,
  actionsTwoSmall: 80,
} as const;

/** Row geometry the solver predicts from: base row heights per presentation, chip height, and the gutter stack. */
export const lineItemGridRowMetrics = {
  /** Row base height in the default presentation. */
  rowBaseDefault: 44,
  /** Row base height in the small view without labels. */
  rowBaseSmall: 48,
  /** Row base height in the labelled small view. */
  rowBaseLabelled: 48,
  /** Height of one band chip. */
  chipHeight: 40,
  /** Lead (rule, margin, padding) each band line pays, labelled vs not. */
  chipLeadLabelled: 15,
  chipLead: 6,
  /** Height of the number, selection and menu stack in the line gutter, which floors the row when actions ride there. */
  gutterStack: 103,
  /** Gap between chips on a line, and the inset a chip gives up against its column floor. */
  chipGap: 10,
  chipInset: 8,
  /** Extra width a mismatch-bump column takes while any line fails its arithmetic check, for the mark. */
  mismatchBump: 20,
} as const;

/** Widening tolerance: a plan only promotes again once the surplus exceeds this. */
export const lineItemGridHysteresisPx = 24;

/** Padding a column gives up below the boundary when it has no explicit small floor. */
const SMALL_VIEW_PAD = 4;

const defaultOptions: LineItemGridPlanOptions = { stack: true, labels: true, selection: true };

/** Columns of a spec that currently exist. */
function activeColumns(spec: LineItemGridPlanSpec, present: ReadonlySet<string>): LineItemGridPlanColumn[] {
  return spec.columns.filter((column) => !column.optional || present.has(column.id));
}

/**
 * The width at which the default presentation actually fits: its unmerged floor with short headers and one action.
 * Above this width the continuum stands down. It moves with the invoice (an optional column widens it) and
 * deliberately ignores the mismatch bump, so an edit cannot flip the presentation under the reviewer's hands.
 */
export function lineItemGridDefaultFloor(
  spec: LineItemGridPlanSpec,
  input: { present?: Iterable<string>; selection?: boolean } = {},
): number {
  const F = lineItemGridOwnedFloors;
  const present = new Set(input.present ?? []);
  const columns = activeColumns(spec, present).reduce((sum, column) => sum + column.shortFloor, 0);
  return (input.selection === false ? 0 : F.select) + F.line + columns + F.actionsOne;
}

/** Narrowest honest width: the line gutter plus the flex column at its small floor. Below it the pane scrolls. */
export function lineItemGridBaseNeed(spec: LineItemGridPlanSpec): number {
  const flex = spec.columns.find((column) => column.id === spec.flexId);
  return lineItemGridOwnedFloors.lineSmall + (flex ? (flex.smallFloor ?? flex.floor) : 0);
}

type ColumnWidths = Record<string, number>;

interface SolverContext {
  spec: LineItemGridPlanSpec;
  W: number;
  avail: number;
  opts: LineItemGridPlanOptions;
  work: Set<string>;
  mismatch: boolean;
  present: Set<string>;
  dsDefault: boolean;
  labelled: boolean;
  order: readonly string[];
  selectColumn: boolean;
  gutterActions: boolean;
  A2: number;
  A1: number;
  /** Merge member id to its primary id, so work on a member counts against the primary. */
  mergePrimary: Map<string, string>;
}

interface SolverState {
  visible: Set<string>;
  headers: LineItemGridHeaderMode;
  merged: boolean;
  actionsW: number;
  widths: ColumnWidths;
  rung: LineItemGridRung;
}

function solverContext(input: LineItemGridPlanInput): SolverContext {
  if (
    !Number.isFinite(input.containerWidth) ||
    input.containerWidth < 0 ||
    !Number.isFinite(input.scrollGutter ?? 0) ||
    (input.scrollGutter ?? 0) < 0
  ) {
    throw new RangeError('Line-item container width and scrollbar gutter must be finite, nonnegative CSS pixels.');
  }
  const F = lineItemGridOwnedFloors;
  const { spec } = input;
  const opts: LineItemGridPlanOptions = { ...defaultOptions, ...input.options };
  const W = input.containerWidth;
  const avail = W - (input.scrollGutter ?? 0);
  const present = new Set(input.present ?? []);
  const boundary = spec.boundaryFloor ?? lineItemGridDefaultFloor(spec, { present, selection: opts.selection });
  const dsDefault = avail >= boundary;
  const mergePrimary = new Map<string, string>();
  for (const merge of spec.merges) for (const member of merge.members) mergePrimary.set(member, merge.primary);
  const defaultOrder = [
    LINE_ITEM_GRID_SELECT,
    LINE_ITEM_GRID_LINE,
    ...spec.columns.map((column) => column.id),
    LINE_ITEM_GRID_ACTIONS,
  ];
  const smallOrder = [LINE_ITEM_GRID_SELECT, LINE_ITEM_GRID_LINE, ...spec.smallOrder, LINE_ITEM_GRID_ACTIONS];
  return {
    spec,
    W,
    avail,
    opts,
    work: new Set(input.work),
    mismatch: input.mismatch,
    present,
    dsDefault,
    labelled: opts.labels && !dsDefault,
    order: dsDefault ? defaultOrder : smallOrder,
    selectColumn: opts.selection && dsDefault,
    gutterActions: !dsDefault,
    A2: dsDefault ? F.actionsTwo : F.actionsTwoSmall,
    A1: dsDefault ? F.actionsOne : F.actionsOneSmall,
    mergePrimary,
  };
}

/** The floor a data column plans at under the current presentation. */
function floorOf(
  context: SolverContext,
  column: LineItemGridPlanColumn,
  headers: LineItemGridHeaderMode,
  merged: boolean,
): number {
  const { spec, dsDefault, mismatch } = context;
  const merge = spec.merges.find((group) => group.primary === column.id);
  if (merged && merge) return dsDefault ? merge.floor : merge.smallFloor;
  if (merged && spec.merges.some((group) => group.members.includes(column.id))) return 0;
  if (!dsDefault && column.smallFloor !== undefined) return column.smallFloor;
  const bump = column.mismatchBump && mismatch ? lineItemGridRowMetrics.mismatchBump : 0;
  const base = (headers === 'short' ? column.shortFloor : column.floor) + bump;
  return dsDefault ? base : base - SMALL_VIEW_PAD;
}

function floorsFor(
  context: SolverContext,
  headers: LineItemGridHeaderMode,
  merged: boolean,
  actionsWidth: number,
): ColumnWidths {
  const F = lineItemGridOwnedFloors;
  const widths: ColumnWidths = {
    [LINE_ITEM_GRID_SELECT]: F.select,
    [LINE_ITEM_GRID_LINE]: context.dsDefault ? F.line : F.lineSmall,
    [LINE_ITEM_GRID_ACTIONS]: actionsWidth,
  };
  for (const column of context.spec.columns) widths[column.id] = floorOf(context, column, headers, merged);
  return widths;
}

function declaredWidths(context: SolverContext): ColumnWidths {
  const widths: ColumnWidths = { ...lineItemGridOwnedDeclaredWidths };
  for (const column of context.spec.columns) {
    const bump = column.mismatchBump && context.mismatch ? lineItemGridRowMetrics.mismatchBump : 0;
    widths[column.id] = bump ? Math.max(column.declaredWidth, column.floor + bump) : column.declaredWidth;
  }
  return widths;
}

function sumOf(visible: Set<string>, widths: ColumnWidths): number {
  return [...visible].reduce((sum, column) => sum + (widths[column] || 0), 0);
}

function reduceWidthRungs(context: SolverContext, state: SolverState): void {
  // R2 never applies to a labelled row with no header.
  if (!context.labelled && sumOf(state.visible, state.widths) > context.avail) {
    state.headers = 'short';
    state.widths = floorsFor(context, 'short', false, context.A2);
    state.rung = 'R2 · short headers';
  }
  // R3 cannot relocate information above the computed default boundary.
  if (!context.dsDefault && sumOf(state.visible, state.widths) > context.avail && context.spec.merges.length > 0) {
    state.merged = true;
    for (const merge of context.spec.merges) for (const member of merge.members) state.visible.delete(member);
    state.widths = floorsFor(context, state.headers, true, context.A2);
    state.rung = 'R3 · Qty·UOM merged';
  }
  // R4 preserves unmerged members whenever R3 was gated.
  if (sumOf(state.visible, state.widths) > context.avail) {
    state.actionsW = context.A1;
    state.widths = floorsFor(context, state.headers, state.merged, context.A1);
    state.rung = 'R4 · one action';
  }
}

function evictColumn(context: SolverContext, state: SolverState, column: string): void {
  state.visible.delete(column);
  const partner = context.spec.pairs[column];
  if (partner) state.visible.delete(partner);
}

function vetoedColumn(context: SolverContext, column: string, work: Set<string>): boolean {
  const partner = context.spec.pairs[column];
  return work.has(column) || (partner !== undefined && work.has(partner));
}

function evictUntilFit(
  context: SolverContext,
  state: SolverState,
  columns: readonly string[],
  work?: Set<string>,
): void {
  for (const column of columns) {
    if (sumOf(state.visible, state.widths) <= context.avail) break;
    if (!work || !vetoedColumn(context, column, work)) evictColumn(context, state, column);
  }
}

function reduceColumnRungs(context: SolverContext, state: SolverState): void {
  if (context.dsDefault || sumOf(state.visible, state.widths) <= context.avail) return;
  const workColumns = new Set<string>([...context.work].map((field) => context.mergePrimary.get(field) ?? field));
  evictUntilFit(context, state, context.spec.pop, workColumns);
  state.rung = 'R5 · pop-in';
  if (context.opts.stack && sumOf(state.visible, state.widths) > context.avail) {
    evictUntilFit(context, state, [...context.spec.pop, ...context.spec.stack]);
    state.rung = 'R6 · stacked';
  }
}

/** Whether a column belongs to the starting set: grid-owned columns by presentation, data columns by existence. */
function isColumnShown(context: SolverContext, existing: ReadonlySet<string>, column: string): boolean {
  if (column === LINE_ITEM_GRID_SELECT) return context.selectColumn;
  if (column === LINE_ITEM_GRID_ACTIONS) return !context.gutterActions;
  return column === LINE_ITEM_GRID_LINE || existing.has(column);
}

/** The flex column's floor under the current presentation; zero when the spec has no flex column. */
function flexFloorOf(context: SolverContext, flexColumn: LineItemGridPlanColumn | undefined): number {
  if (!flexColumn) return 0;
  return context.dsDefault ? flexColumn.floor : (flexColumn.smallFloor ?? flexColumn.floor);
}

function initialRungs(context: SolverContext): SolverState {
  const existing = new Set(activeColumns(context.spec, context.present).map((column) => column.id));
  const visible = new Set<string>(
    (context.dsDefault
      ? [
          LINE_ITEM_GRID_SELECT,
          LINE_ITEM_GRID_LINE,
          ...context.spec.columns.map((column) => column.id),
          LINE_ITEM_GRID_ACTIONS,
        ]
      : [LINE_ITEM_GRID_SELECT, LINE_ITEM_GRID_LINE, ...context.spec.smallOrder, LINE_ITEM_GRID_ACTIONS]
    ).filter((column) => isColumnShown(context, existing, column)),
  );
  const headers: LineItemGridHeaderMode = context.labelled ? 'short' : 'long';
  const declared = declaredWidths(context);
  if (sumOf(visible, declared) <= context.avail) {
    return {
      visible,
      headers,
      merged: false,
      actionsW: lineItemGridOwnedDeclaredWidths.actions,
      widths: declared,
      rung: 'R0 · declared',
    };
  }
  const state: SolverState = {
    visible,
    headers,
    merged: false,
    actionsW: context.A2,
    widths: floorsFor(context, headers, false, context.A2),
    rung: 'R1 · floors',
  };
  reduceWidthRungs(context, state);
  reduceColumnRungs(context, state);
  return state;
}

function sameProfile(context: SolverContext, prev: LineItemGridColumnPlan | null | undefined): boolean {
  return (
    prev?.mismatch === context.mismatch &&
    prev.present.length === context.present.size &&
    prev.present.every((id) => context.present.has(id)) &&
    prev.work.length === context.work.size &&
    prev.work.every((field) => context.work.has(field)) &&
    prev.options?.selection === context.opts.selection &&
    prev.options?.stack === context.opts.stack &&
    prev.options?.labels === context.opts.labels
  );
}

function promotedRung(state: SolverState, prev: LineItemGridColumnPlan): boolean {
  const prevVisible = new Set(prev.visible);
  return (
    [...state.visible].some((column) => !prevVisible.has(column)) ||
    state.actionsW > prev.actionsW ||
    (prev.merged && !state.merged) ||
    (prev.headers === 'short' && state.headers === 'long') ||
    (prev.rung.startsWith('R1') && state.rung.startsWith('R0'))
  );
}

function applyHysteresis(
  context: SolverContext,
  state: SolverState,
  prev: LineItemGridColumnPlan | null | undefined,
): void {
  const profileMatches = sameProfile(context, prev);
  const HYST = lineItemGridHysteresisPx;
  if (
    prev &&
    profileMatches &&
    prev.dsDefault === context.dsDefault &&
    context.W > prev.W &&
    context.W - prev.W < 2 * HYST
  ) {
    if (promotedRung(state, prev) && sumOf(state.visible, state.widths) + HYST > context.avail) {
      state.visible = new Set(prev.visible);
      state.headers = prev.headers;
      state.merged = prev.merged;
      state.actionsW = prev.actionsW;
      state.widths = { ...prev.widths };
      state.rung = prev.rung;
    }
  }
}

function distributeSurplus(context: SolverContext, state: SolverState, need: number, residual: boolean): ColumnWidths {
  const applied: ColumnWidths = { ...state.widths };
  const surplus = residual ? 0 : Math.max(0, context.avail - need);
  const { flexId, surplusSharer } = context.spec;
  if (surplus > 0) {
    if (state.rung.startsWith('R0') && surplusSharer) {
      const share = Math.floor(surplus / 3);
      applied[surplusSharer] = state.widths[surplusSharer] + share;
      applied[flexId] = state.widths[flexId] + (surplus - share);
    } else {
      applied[flexId] = state.widths[flexId] + surplus;
    }
  }
  return applied;
}

function packChipLines(chips: string[], widths: ColumnWidths, chipStripW: number): string[][] {
  const M = lineItemGridRowMetrics;
  const stripAvail = Math.max(60, chipStripW);
  const chipLines: string[][] = [];
  let used = 0;
  for (const column of chips) {
    const width = widths[column] - M.chipInset;
    if (!chipLines.length || used + M.chipGap + width > stripAvail) {
      chipLines.push([column]);
      used = width;
    } else {
      chipLines.at(-1)?.push(column);
      used += M.chipGap + width;
    }
  }
  return chipLines;
}

function rowBaseFor(context: SolverContext): number {
  const M = lineItemGridRowMetrics;
  if (context.dsDefault) return M.rowBaseDefault;
  return context.labelled ? M.rowBaseLabelled : M.rowBaseSmall;
}

function tierFor(context: SolverContext, rung: LineItemGridRung, residual: boolean, chipCount: number): string {
  if (context.avail < lineItemGridBaseNeed(context.spec)) return 'Floor · pane scrolls';
  if (residual) return 'Residual scroll';
  if (chipCount) {
    const prefix = rung.startsWith('R6') ? 'Stacked' : 'Pop-in';
    const suffix = chipCount > 1 ? 's' : '';
    return `${prefix} · ${chipCount} chip${suffix}`;
  }
  if (context.dsDefault) return `${rung} · DS default`;
  return rung;
}

/**
 * Solve the column plan for one container width.
 *
 * Pass the previous plan to get hysteresis: a widening of less than twice {@link lineItemGridHysteresisPx} that
 * would promote a column, header or control is held back until the surplus clears the tolerance, and never across the
 * boundary: a plan is always wholly one presentation.
 *
 * @throws RangeError when the width or scrollbar gutter is negative or not finite.
 */
export function solveLineItemGridColumnPlan(
  input: LineItemGridPlanInput,
  prev?: LineItemGridColumnPlan | null,
): LineItemGridColumnPlan {
  const context = solverContext(input);
  const plan = solveContinuum(context, prev);
  return context.labelled && context.spec.record ? recordLayout(context, plan, context.spec.record) : plan;
}

function solveContinuum(
  context: SolverContext,
  prev: LineItemGridColumnPlan | null | undefined,
): LineItemGridColumnPlan {
  const state = initialRungs(context);
  applyHysteresis(context, state, prev);
  const { visible, headers, merged, actionsW, widths, rung } = state;
  const existing = new Set(activeColumns(context.spec, context.present).map((column) => column.id));
  const chips = context.spec.chipOrder.filter((column) => !visible.has(column) && existing.has(column));
  const need = sumOf(visible, widths);
  const residual = need > context.avail;
  const applied = distributeSurplus(context, state, need, residual);
  const flexColumn = context.spec.columns.find((column) => column.id === context.spec.flexId);
  const flexFloor = flexFloorOf(context, flexColumn);
  const descW = residual ? flexFloor : applied[context.spec.flexId];
  const beforeFlex = context.order
    .slice(0, context.order.indexOf(context.spec.flexId))
    .filter((column) => visible.has(column))
    .reduce((sum, column) => sum + (widths[column] || 0), 0);
  const chipStripW =
    (residual ? need : context.avail) - (context.gutterActions ? 0 : widths[LINE_ITEM_GRID_ACTIONS]) - beforeFlex - 8;
  const chipLines = packChipLines(chips, widths, chipStripW);
  const lines = chipLines.length;
  const M = lineItemGridRowMetrics;
  const chipLead = context.labelled ? M.chipLeadLabelled : M.chipLead;
  const rowHeight = Math.max(
    rowBaseFor(context) + (chipLead + M.chipHeight) * lines,
    context.gutterActions ? M.gutterStack : 0,
  );
  const pins: Partial<Record<string, LineItemGridPin>> = context.gutterActions
    ? {}
    : { [LINE_ITEM_GRID_ACTIONS]: 'right' };
  // Order lists every column the grid defines (absent optional ones included); `visible` is what renders.
  const order = context.order;

  return {
    W: context.W,
    tier: tierFor(context, rung, residual, chips.length),
    rung,
    dsDefault: context.dsDefault,
    labelled: context.labelled,
    gutterActions: context.gutterActions,
    residual,
    headers,
    merged,
    actionsW,
    need,
    visible: order.filter((column) => visible.has(column)),
    chips,
    chipLines,
    widths,
    applied,
    descW,
    chipStripW,
    rowHeight,
    lines,
    pins,
    order: [...order],
    work: [...context.work],
    mismatch: context.mismatch,
    present: [...context.present],
    options: { ...context.opts },
  };
}

/** Inputs shared by every band while packing a reading-order record. */
interface BandPacking {
  record: RecordLayoutHint;
  preferred: (id: string) => number;
  bump: (id: string) => number;
  bumpId: string | undefined;
  available: number;
}
/**
 * Packs one band's fields into lines no wider than `available`, compressing toward the compact widths first and
 * keeping the keep-together pair on one line when it fits. Writes each field's chip width into `widths`.
 */
function packBand(fields: string[], packing: BandPacking, widths: ColumnWidths): string[][] {
  const M = lineItemGridRowMetrics;
  const { record, bump, available } = packing;
  const sized = bandSizer(fields, packing);
  const [pairLeft, pairRight] = record.keepTogether ?? [];
  const pairWidth =
    pairLeft && pairRight && fields.includes(pairLeft) && fields.includes(pairRight)
      ? sized(pairLeft) + M.chipGap + sized(pairRight) + bump(pairRight)
      : undefined;
  const lines: string[][] = [];
  let line: string[] = [];
  let used = 0;
  for (const id of fields) {
    const width = Math.min(available, sized(id) + bump(id));
    const required = id === pairLeft && pairWidth !== undefined && pairWidth <= available ? pairWidth : width;
    if (line.length > 0 && used + M.chipGap + required > available + 0.001) {
      lines.push(line);
      line = [];
      used = 0;
    }
    used += (line.length > 0 ? M.chipGap : 0) + width;
    widths[id] = width + M.chipInset;
    line.push(id);
  }
  if (line.length > 0) lines.push(line);
  return lines;
}
/**
 * The width each field of a band takes: its preferred width, compressed toward its compact width when every field of
 * the band lists one and the band would otherwise overflow.
 */
function bandSizer(fields: string[], packing: BandPacking): (id: string) => number {
  const M = lineItemGridRowMetrics;
  const { record, preferred, bumpId, available } = packing;
  const compact = record.compact;
  if (compact === undefined || !fields.every((id) => compact[id] !== undefined)) return preferred;
  const gaps = (fields.length - 1) * M.chipGap + (bumpId && fields.includes(bumpId) ? M.mismatchBump : 0);
  const bandPreferred = fields.reduce((sum, id) => sum + preferred(id), gaps);
  const bandMinimum = fields.reduce((sum, id) => sum + (compact[id] ?? 0), gaps);
  const compression =
    available >= bandMinimum && available < bandPreferred
      ? (bandPreferred - available) / (bandPreferred - bandMinimum)
      : 0;
  return (id) => preferred(id) - compression * (preferred(id) - (compact[id] ?? 0));
}
/** Gives each line's flexible fields an equal share of the width the line leaves spare. */
function shareFlexibleSpace(chipLines: string[][], flexible: Set<string>, widths: ColumnWidths, available: number) {
  const M = lineItemGridRowMetrics;
  for (const line of chipLines) {
    const sharers = line.filter((id) => flexible.has(id));
    if (sharers.length === 0) continue;
    const used = line.reduce((sum, id) => sum + widths[id] - M.chipInset, 0) + (line.length - 1) * M.chipGap;
    for (const id of sharers) widths[id] += Math.max(0, available - used) / sharers.length;
  }
}
/**
 * Re-lays a labelled small-view plan as a fixed reading-order record (`spec.record`): one gutter column and one full-
 * width column whose band holds every field, line by line, in band order. Widths: each field takes its preferred
 * width; a band whose fields all list a compact width compresses toward it before wrapping; the keep-together pair
 * stays on one line whenever it fits; flexible fields share the spare width of their line. Packing depends only on
 * the pane width, so edits and confidence never move a field. Mirrors the ap-prototype `invoiceItemsRecordLayout`.
 */
function recordLayout(
  context: SolverContext,
  base: LineItemGridColumnPlan,
  record: RecordLayoutHint,
): LineItemGridColumnPlan {
  const M = lineItemGridRowMetrics;
  const existing = new Set(activeColumns(context.spec, context.present).map((column) => column.id));
  const floorOf = (id: string) => context.spec.columns.find((column) => column.id === id)?.floor ?? 0;
  const preferred = (id: string) => record.preferred[id] ?? floorOf(id);
  const bumpId = context.spec.columns.find((column) => column.mismatchBump)?.id;
  const bump = (id: string) => (id === bumpId ? M.mismatchBump : 0);
  const gutter = base.applied[LINE_ITEM_GRID_LINE] ?? lineItemGridOwnedFloors.lineSmall;
  const contentWidth = Math.max(0, base.W - gutter);
  // The grid cell has two 1px borders, then the record has 4px side insets.
  const available = Math.max(1, contentWidth - 10);
  const widths: ColumnWidths = { ...base.widths };
  const chipLines: string[][] = [];

  const packing: BandPacking = { record, preferred, bump, bumpId, available };
  for (const band of record.bands) {
    const fields = band.filter((id) => existing.has(id));
    if (fields.length > 0) chipLines.push(...packBand(fields, packing, widths));
  }
  shareFlexibleSpace(chipLines, new Set(record.flexible ?? []), widths, available);
  const flexId = context.spec.flexId;
  const rowHeight = Math.max(
    record.minRowHeight ?? 0,
    M.gutterStack,
    M.rowBaseLabelled + Math.max(0, chipLines.length - 1) * (M.chipHeight + M.chipLeadLabelled),
  );
  return {
    ...base,
    record: true,
    tier: 'Narrow · reading order',
    rung: 'R6 · stacked',
    merged: context.spec.merges.length > 0,
    gutterActions: true,
    actionsW: gutter,
    residual: false,
    pins: {},
    visible: [LINE_ITEM_GRID_LINE, flexId],
    chips: chipLines.flat(),
    chipLines,
    widths,
    applied: { ...base.applied, [LINE_ITEM_GRID_LINE]: gutter, [flexId]: contentWidth },
    need: base.W,
    descW: contentWidth,
    chipStripW: contentWidth,
    rowHeight,
    lines: chipLines.length,
  };
}

/**
 * The invoice preset's plan spec, transcribed from the design-system constants. The invoice field schema builds an
 * identical spec through `buildPlanSpec`; this literal exists so the golden tests pin the solver independently of the
 * schema layer.
 */
export const INVOICE_PLAN_SPEC: LineItemGridPlanSpec = {
  columns: [
    { id: 'itemNumber', declaredWidth: 110, floor: 113, shortFloor: 113 },
    { id: 'itemName', declaredWidth: 160, floor: 173, shortFloor: 173, smallFloor: 150 },
    { id: 'quantity', declaredWidth: 96, floor: 67, shortFloor: 67 },
    { id: 'uom', declaredWidth: 100, floor: 100, shortFloor: 100 },
    { id: 'catchweightQuantity', declaredWidth: 104, floor: 103, shortFloor: 90, optional: true },
    { id: 'unitPrice', declaredWidth: 120, floor: 105, shortFloor: 81 },
    { id: 'extendedPrice', declaredWidth: 130, floor: 103, shortFloor: 103, mismatchBump: true },
    { id: 'glCode', declaredWidth: 110, floor: 100, shortFloor: 100 },
  ],
  smallOrder: [
    'itemNumber',
    'itemName',
    'quantity',
    'uom',
    'glCode',
    'unitPrice',
    'extendedPrice',
    'catchweightQuantity',
  ],
  flexId: 'itemName',
  surplusSharer: 'itemNumber',
  pop: ['glCode', 'itemNumber', 'catchweightQuantity'],
  stack: ['quantity', 'unitPrice', 'extendedPrice'],
  pairs: { quantity: 'unitPrice', unitPrice: 'quantity' },
  chipOrder: ['catchweightQuantity', 'itemNumber', 'glCode', 'quantity', 'unitPrice', 'extendedPrice'],
  merges: [{ primary: 'quantity', members: ['uom'], floor: 135, smallFloor: 137 }],
};
