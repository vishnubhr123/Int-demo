import type {
  CreateFilterHandlerFunc,
  DoesFilterPassParams,
  FilterHandler,
} from 'ag-grid-community';

/** Model shape shared by the single-select filter display + floating filter. */
export interface SingleSelectFilterModel {
  filterType: 'singleSelect';
  value: string;
}

/**
 * Filter handler for the single-select column filter (AG Grid v36
 * `enableFilterHandlers` API).
 *
 * The handler owns the row-matching logic (`doesFilterPass`) and the read-only
 * string representation (`getModelAsString`). It is stateless — the model is
 * supplied by the grid on every call — so the header-menu display and the
 * floating filter (both controlled by the same grid-owned model) can never
 * disagree about the active value.
 */
export const createSingleSelectFilterHandler: CreateFilterHandlerFunc<
  unknown,
  unknown,
  unknown,
  SingleSelectFilterModel
> = (params): FilterHandler<unknown, unknown, SingleSelectFilterModel> => {
  // Real columns expose `field`; virtual filters (Filters Tool Panel) have no
  // `field`, only a `colId` that equals the row-data key. Fall back to the
  // colId so both paths can read the row value.
  const field = params.colDef.field ?? params.column.getColId();

  return {
    doesFilterPass(
      passParams: DoesFilterPassParams<unknown, unknown, SingleSelectFilterModel>,
    ): boolean {
      const model = passParams.model;
      // No model or empty value → filter inactive → every row passes.
      if (!model?.value) return true;
      if (!field) return true;
      const value = (passParams.data as Record<string, unknown>)?.[field];
      return String(value) === model.value;
    },

    getModelAsString(model): string {
      return model?.value ?? '';
    },
  };
};
