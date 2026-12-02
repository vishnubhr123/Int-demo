import type {
  CreateFilterHandlerFunc,
  DoesFilterPassParams,
  FilterHandler,
} from 'ag-grid-community';

/** Model shape for the toggle filter. */
export interface ToggleFilterModel {
  filterType: 'toggle';
  active: true;
  trueValue: unknown;
}

/**
 * Filter handler for the toggle column filter (AG Grid v36
 * `enableFilterHandlers` API).
 *
 * Stateless: the model carries the `trueValue` to match against, so
 * `doesFilterPass` needs no closure state. When the model is null/inactive,
 * every row passes.
 */
export const createToggleFilterHandler: CreateFilterHandlerFunc<
  unknown,
  unknown,
  unknown,
  ToggleFilterModel
> = (params): FilterHandler<unknown, unknown, ToggleFilterModel> => {
  // Real columns expose `field`; virtual filters (Filters Tool Panel) have no
  // `field`, only a `colId` that equals the row-data key. Fall back to the
  // colId so both paths can read the row value.
  const field = params.colDef.field ?? params.column.getColId();

  return {
    doesFilterPass(
      passParams: DoesFilterPassParams<unknown, unknown, ToggleFilterModel>,
    ): boolean {
      const model = passParams.model;
      if (!model?.active) return true;
      if (!field) return true;
      const value = (passParams.data as Record<string, unknown>)?.[field];
      return value === model.trueValue;
    },

    getModelAsString(model): string {
      return model?.active ? 'on' : '';
    },
  };
};
