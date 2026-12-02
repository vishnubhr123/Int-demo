/**
 * Selection aggregation status bar (FR-11): Sum / Average / Count / Min / Max of the selected
 * cells. Independent of charts (Q2 = B). Its modules are already part of the DataGrid bundle,
 * so they are supplied synchronously (BR-73).
 *
 * @internal
 */
import type { Module, StatusPanelDef } from 'ag-grid-community';
import { CellSelectionModule, ClipboardModule, StatusBarModule } from 'ag-grid-enterprise';

/** AG Grid options for selection aggregation (E13). */
export interface SelectionAggregationGridOptions {
  cellSelection: true;
  suppressCellFocus: false;
  enableCellTextSelection: false;
  statusBar: { statusPanels: StatusPanelDef[] };
}

export type ResolvedSelectionAggregation =
  | { on: false }
  | { on: true; modules: Module[]; gridOptions: SelectionAggregationGridOptions };

const MODULES: Module[] = [CellSelectionModule, StatusBarModule, ClipboardModule];

/** Only `true` turns it on (BR-70). Pure apart from returning shared module references. */
export function resolveSelectionAggregation(flag: unknown): ResolvedSelectionAggregation {
  if (flag !== true) return { on: false };
  return {
    on: true,
    modules: MODULES,
    gridOptions: {
      cellSelection: true,
      suppressCellFocus: false,
      enableCellTextSelection: false,
      statusBar: { statusPanels: [{ statusPanel: 'agAggregationComponent', align: 'right' }] },
    },
  };
}
