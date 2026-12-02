import type { GridOptions } from 'ag-grid-community';

/**
 * Keeps AG Grid's fetch block size aligned with its pagination page size.
 *
 * AG Grid treats `paginationPageSize` (how many rows a page shows) and `cacheBlockSize`
 * (how many rows one datasource fetch returns) as independent options, and never validates
 * that they agree — `getBlockSize()` reads `cacheBlockSize` and falls back to 100. When the
 * two disagree, one page is assembled from several fetches: a 20-row page with a 10-row
 * block issues two `getRows` calls, which the server sees as "page 1 size 10" and
 * "page 2 size 10".
 *
 * It gets worse with `maxBlocksInCache`. Retention is computed per *viewport*, not per page
 * (`numberOfBlocksToRetain = Math.max(blocksInViewport.size, maxBlocksInCache)`), so a page
 * spanning several blocks is only partially cached and scrolling within it purges and
 * refetches rows already on screen.
 *
 * This module makes one page equal exactly one block, which removes both problems.
 *
 * @since 0.2.0
 */

/** Row models that fetch rows through a datasource in blocks. Client-side holds all rows in memory. */
const BLOCK_FETCHING_ROW_MODELS: ReadonlySet<string> = new Set(['serverSide', 'infinite']);

/**
 * AG Grid's documented default for `paginationPageSize`.
 *
 * Used as the final fallback so the resolved block size matches what AG Grid would page by
 * when the consumer supplies no usable page size.
 *
 * @since 0.2.0
 */
export const AG_GRID_DEFAULT_PAGE_SIZE = 100;

/**
 * Blocks retained when the grid is paginated.
 *
 * One page equals one block, so retaining a single block means "hold exactly the page on
 * screen". Scrolling within the page never refetches; navigating away discards it, so
 * returning to a page fetches fresh data.
 *
 * @since 0.2.0
 */
export const PAGINATED_MAX_BLOCKS_IN_CACHE = 1;

/**
 * Why the resolver declined to align a grid.
 *
 * - `client-side` — no datasource, so block size has no meaning
 * - `pagination-off` — no pages to align a block size to
 * - `auto-page-size` — page size is derived from viewport height, not supplied by the consumer
 *
 * @since 0.2.0
 */
export type PaginationSkipReason = 'client-side' | 'pagination-off' | 'auto-page-size';

/**
 * Which option supplied the effective page size.
 *
 * @since 0.2.0
 */
export type PageSizeSource = 'paginationPageSize' | 'initialState' | 'default';

/**
 * A consumer-supplied option that the resolver replaced.
 *
 * Recorded so the caller can warn in development without re-deriving the decision.
 *
 * @since 0.2.0
 */
export interface OverriddenOption {
  option: 'cacheBlockSize' | 'maxBlocksInCache';
  suppliedValue: number;
  appliedValue: number;
}

/**
 * What the resolver decided, and why.
 *
 * @since 0.2.0
 */
export type PaginationSyncDecision =
  | { action: 'skip'; reason: PaginationSkipReason }
  | {
      action: 'align';
      pageSize: number;
      pageSizeSource: PageSizeSource;
      overridden: OverriddenOption[];
    };

/**
 * Result of resolving pagination options.
 *
 * @since 0.2.0
 */
export interface PaginationSyncResult<TData = unknown> {
  /** Grid options to hand to AG Grid. Never the same reference as the input. */
  options: Partial<GridOptions<TData>>;
  /** The decision taken, for developer feedback. */
  decision: PaginationSyncDecision;
}

/**
 * A page size AG Grid can actually page by.
 *
 * Mirrors AG Grid's own `getBlockSize()` guard, which requires `blockSize > 0`. Rejects
 * zero, negatives, fractions, `NaN` and non-numbers.
 */
function isUsablePageSize(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

/**
 * Resolves the page size AG Grid will actually paginate by.
 *
 * Precedence matches AG Grid's own: a concrete `paginationPageSize` overrides the
 * initial-state value, which overrides the built-in default. Candidates that are not
 * positive integers are skipped rather than corrected, so resolution falls through to the
 * next source — the same behaviour as AG Grid's `getBlockSize()`.
 *
 * Consumers commonly supply both `paginationPageSize` and `initialState.pagination.pageSize`
 * at once, so the precedence between them is load-bearing rather than theoretical.
 *
 * @param options - Grid options to read
 * @returns The effective page size and which option supplied it
 * @since 0.2.0
 */
export function resolveEffectivePageSize<TData = unknown>(
  options: Partial<GridOptions<TData>>,
): { pageSize: number; source: PageSizeSource } {
  if (isUsablePageSize(options.paginationPageSize)) {
    return { pageSize: options.paginationPageSize, source: 'paginationPageSize' };
  }

  const initialPageSize = options.initialState?.pagination?.pageSize;
  if (isUsablePageSize(initialPageSize)) {
    return { pageSize: initialPageSize, source: 'initialState' };
  }

  return { pageSize: AG_GRID_DEFAULT_PAGE_SIZE, source: 'default' };
}

/**
 * Aligns `cacheBlockSize` and `maxBlocksInCache` to the effective pagination page size.
 *
 * Pure and total: never mutates its input, never throws, and always returns a fresh options
 * object. That is what allows the alignment rules to be property-tested without a DOM, a
 * grid instance or an async harness.
 *
 * Alignment applies only to a paginated grid using a block-fetching row model. In every
 * other case the options are passed through untouched:
 *
 * | Condition | Outcome |
 * | --- | --- |
 * | Client-side row model | Skip — no datasource, so block size is meaningless |
 * | `pagination` not `true` | Skip — no pages, so `cacheBlockSize` is a genuine tuning knob |
 * | `paginationAutoPageSize` | Skip — page size comes from viewport height, not the consumer |
 * | Otherwise | Align `cacheBlockSize` to the page size, retain one block |
 *
 * A consumer-supplied `cacheBlockSize` or `maxBlocksInCache` is overridden when the grid is
 * paginated. That is deliberate: those two options are what consumers get wrong, and the
 * whole point of this wrapper is to remove the opportunity.
 *
 * @param options - Grid options as supplied by the consumer
 * @returns Resolved options plus the decision taken
 * @since 0.2.0
 */
export function resolvePaginationOptions<TData = unknown>(
  options: Partial<GridOptions<TData>>,
): PaginationSyncResult<TData> {
  // Totality guard. The type system says this cannot be null, and `DataGrid` always passes a
  // real object, but a resolver that throws is a resolver that can take a grid down — and a
  // property test on arbitrary input found this exact crash. A missing options object has no
  // server-side row model, so it takes the same path as a client-side grid.
  if (options === null || options === undefined) {
    return { options: {}, decision: { action: 'skip', reason: 'client-side' } };
  }

  // A shallow copy is returned in every branch, including skips, so callers can never
  // accidentally rely on receiving their own object back.
  const passThrough = { ...options };

  const rowModelType = options.rowModelType;
  if (rowModelType === undefined || !BLOCK_FETCHING_ROW_MODELS.has(rowModelType)) {
    return { options: passThrough, decision: { action: 'skip', reason: 'client-side' } };
  }

  if (options.pagination !== true) {
    return { options: passThrough, decision: { action: 'skip', reason: 'pagination-off' } };
  }

  if (options.paginationAutoPageSize === true) {
    return { options: passThrough, decision: { action: 'skip', reason: 'auto-page-size' } };
  }

  const { pageSize, source } = resolveEffectivePageSize(options);

  // Only a value that differs from what will be applied counts as an override. A consumer
  // who already passed the correct block size gets no warning, because nothing was changed
  // out from under them.
  const overridden: OverriddenOption[] = [];
  if (typeof options.cacheBlockSize === 'number' && options.cacheBlockSize !== pageSize) {
    overridden.push({
      option: 'cacheBlockSize',
      suppliedValue: options.cacheBlockSize,
      appliedValue: pageSize,
    });
  }
  if (
    typeof options.maxBlocksInCache === 'number' &&
    options.maxBlocksInCache !== PAGINATED_MAX_BLOCKS_IN_CACHE
  ) {
    overridden.push({
      option: 'maxBlocksInCache',
      suppliedValue: options.maxBlocksInCache,
      appliedValue: PAGINATED_MAX_BLOCKS_IN_CACHE,
    });
  }

  return {
    options: {
      ...passThrough,
      cacheBlockSize: pageSize,
      maxBlocksInCache: PAGINATED_MAX_BLOCKS_IN_CACHE,
    },
    decision: { action: 'align', pageSize, pageSizeSource: source, overridden },
  };
}
