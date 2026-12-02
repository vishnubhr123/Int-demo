/**
 * Line-Item Editor: barrel export.
 *
 * A reusable line-item review set: a schema-driven, plan-driven AG Grid editor with per-cell OCR confidence flags,
 * math-mismatch detection, row confirm, soft-remove and undo, bulk delete, and add-line.
 *
 * Layers:
 * - {@link deriveLineItemReview}: pure derivation engine (invoice preset).
 * - {@link useLineItemReviewState}: session review-state hook (reducer-backed).
 * - {@link solveLineItemGridColumnPlan} and {@link buildPlanSpec}: pure width-continuum planner.
 * - {@link LineItemEditor}: the composed review component (React); `<lp-line-item-editor>`: the web component.
 *
 * @since 0.3.0
 */
// Components
export { LineItemEditor } from './LineItemEditor';
export type {
  LineItemEditorProps,
  LineItemEditorBaseProps,
  BulkRemove,
  BulkRemoveAction,
  ZeroLineRule,
  GhostRow,
} from './LineItemEditor';
export { ItemsEmptyState } from './ItemsEmptyState';
export type { ItemsEmptyStateProps } from './ItemsEmptyState';
export { SchemaAddRow } from './SchemaAddRow';
export type { SchemaAddRowProps } from './SchemaAddRow';
// Engine
export {
  deriveLineItemReview,
  lineItemPatchForEdit,
  lineItemPatchForAdd,
  computeExpectedExtension,
  parseMoney,
  cellKey,
  EMPTY_REVIEW_STATE,
  GL_CODE_SENTINEL,
  REVIEWABLE_FIELDS,
} from './lineItemReview';
// Hooks
export { useLineItemReviewState, lineItemReviewReducer } from './useLineItemReviewState';
export type { UseLineItemReviewStateReturn, LineItemReviewAction } from './useLineItemReviewState';
export { useContainerWidth } from './useContainerWidth';
export type { UseContainerWidthReturn } from './useContainerWidth';
// Width-continuum planner (pure, unit-testable)
export {
  solveLineItemGridColumnPlan,
  lineItemGridDefaultFloor,
  lineItemGridBaseNeed,
  lineItemGridRowMetrics,
  lineItemGridHysteresisPx,
  INVOICE_PLAN_SPEC,
} from './grid/columnPlan';
export type {
  LineItemGridColumnPlan,
  LineItemGridPlanInput,
  LineItemGridPlanSpec,
  LineItemGridPlanColumn,
  LineItemGridPlanMerge,
  LineItemGridPlanOptions,
  LineItemGridRung,
} from './grid/columnPlan';
export { buildPlanSpec } from './grid/planSpec';
// Web Component
export { LPLineItemEditorElement, registerLineItemEditorElement } from './LineItemEditorWebComponent';
// Generic field schema (dynamic, cross-platform grid)
export { normalizeSchema, isValueEmpty, isColumnRequiredEmpty, RESERVED_ROW_KEYS } from './schema';
export type {
  FieldDescriptor,
  ResolvedColumn,
  GenericGridRow,
  FieldKind,
  FieldAlign,
  FieldRole,
  CellValue,
  ReservedRowKey,
  DerivedCheck,
  CellConfidence,
  Confidence,
  SemanticsConfig,
  LayoutHints,
} from './schema';
export { invoiceSchema, invoiceSemantics } from './invoiceSchema';
// Generic domain semantics (opt-in: subtotal, derived check, confidence, grouping)
export {
  computeSubtotal,
  resolveFactor,
  hasDerivedMismatch,
  collectFlags,
  rowNeedsAttention,
  resolveStackGroups,
  resolveMerges,
} from './semantics';
export type { FlagResult } from './semantics';
// Types
export type {
  LineItemFieldId,
  EditableLineItemField,
  OcrConfidence,
  ReviewLineItem,
  AddedLineItem,
  LineItemReviewState,
  OcrLineItemGroup,
  StructuredLineItem,
  InvoiceLineItemSource,
  DeriveOptions,
  LineItemDerivation,
  LineItemPatch,
} from './types';
export { RESERVED_ROW_ACTION_IDS } from './rowExtensions';
export type {
  LineItemRowAction,
  LineItemRowContext,
  LineItemRowExtensions,
  LineItemRowIndicator,
  LineItemRowIndicatorTone,
} from './rowExtensions';
