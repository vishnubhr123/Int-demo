import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import type { GridOptions } from 'ag-grid-community';
import {
  resolvePaginationOptions,
  resolveEffectivePageSize,
  AG_GRID_DEFAULT_PAGE_SIZE,
  PAGINATED_MAX_BLOCKS_IN_CACHE,
} from './paginationSync';

// ─── Shared generators (PBT-07: domain-constrained, reusable) ─────────────────

/** Page sizes that actually appear in product page-size selectors. */
const realisticPageSize = () => fc.constantFrom(5, 10, 20, 25, 50, 100);

/** Values that are not usable page sizes and must fall through to the next source. */
const unusablePageSize = () => fc.constantFrom(0, -1, 2.5, Number.NaN, -100);

/** Row models that fetch through a datasource. */
const blockFetchingRowModel = () => fc.constantFrom<'serverSide' | 'infinite'>('serverSide', 'infinite');

/** A paginated, block-fetching grid — the configuration the resolver acts on. */
const alignableOptions = () =>
  fc.record({
    rowModelType: blockFetchingRowModel(),
    pagination: fc.constant(true as const),
    paginationPageSize: realisticPageSize(),
    cacheBlockSize: fc.option(realisticPageSize(), { nil: undefined }),
    maxBlocksInCache: fc.option(fc.integer({ min: -1, max: 20 }), { nil: undefined }),
  });

const PROPERTY_RUNS = { numRuns: 100 };

// ─── Example-based tests: decision table ─────────────────────────────────────

describe('resolvePaginationOptions — decision table', () => {
  it('skips a client-side grid, leaving options untouched', () => {
    // Arrange
    const options: Partial<GridOptions> = { pagination: true, paginationPageSize: 20 };

    // Act
    const { options: resolved, decision } = resolvePaginationOptions(options);

    // Assert
    expect(decision).toEqual({ action: 'skip', reason: 'client-side' });
    expect(resolved).toEqual(options);
    expect(resolved.cacheBlockSize).toBeUndefined();
  });

  it('skips an explicitly client-side row model', () => {
    // Arrange
    const options: Partial<GridOptions> = {
      rowModelType: 'clientSide',
      pagination: true,
      paginationPageSize: 20,
    };

    // Act
    const { decision } = resolvePaginationOptions(options);

    // Assert
    expect(decision).toEqual({ action: 'skip', reason: 'client-side' });
  });

  it('skips when pagination is off, leaving cacheBlockSize as a tuning knob', () => {
    // Arrange
    const options: Partial<GridOptions> = { rowModelType: 'serverSide', cacheBlockSize: 250 };

    // Act
    const { options: resolved, decision } = resolvePaginationOptions(options);

    // Assert
    expect(decision).toEqual({ action: 'skip', reason: 'pagination-off' });
    expect(resolved.cacheBlockSize).toBe(250);
  });

  it('skips when paginationAutoPageSize is on, because the page size is not consumer-supplied', () => {
    // Arrange
    const options: Partial<GridOptions> = {
      rowModelType: 'serverSide',
      pagination: true,
      paginationAutoPageSize: true,
      paginationPageSize: 20,
    };

    // Act
    const { options: resolved, decision } = resolvePaginationOptions(options);

    // Assert
    expect(decision).toEqual({ action: 'skip', reason: 'auto-page-size' });
    expect(resolved.cacheBlockSize).toBeUndefined();
    expect(resolved.maxBlocksInCache).toBeUndefined();
  });

  it('aligns a paginated server-side grid', () => {
    // Arrange
    const options: Partial<GridOptions> = {
      rowModelType: 'serverSide',
      pagination: true,
      paginationPageSize: 20,
    };

    // Act
    const { options: resolved, decision } = resolvePaginationOptions(options);

    // Assert
    expect(resolved.cacheBlockSize).toBe(20);
    expect(resolved.maxBlocksInCache).toBe(PAGINATED_MAX_BLOCKS_IN_CACHE);
    expect(decision).toEqual({
      action: 'align',
      pageSize: 20,
      pageSizeSource: 'paginationPageSize',
      overridden: [],
    });
  });

  it('aligns a paginated infinite row model identically', () => {
    // Arrange
    const options: Partial<GridOptions> = {
      rowModelType: 'infinite',
      pagination: true,
      paginationPageSize: 50,
    };

    // Act
    const { options: resolved } = resolvePaginationOptions(options);

    // Assert
    expect(resolved.cacheBlockSize).toBe(50);
    expect(resolved.maxBlocksInCache).toBe(1);
  });
});

// ─── Example-based tests: effective page size ────────────────────────────────

describe('resolveEffectivePageSize', () => {
  it('prefers paginationPageSize over initialState', () => {
    // Arrange — the shape real consumers pass: both supplied at once
    const options: Partial<GridOptions> = {
      paginationPageSize: 20,
      initialState: { pagination: { page: 0, pageSize: 50 } },
    };

    // Act
    const result = resolveEffectivePageSize(options);

    // Assert
    expect(result).toEqual({ pageSize: 20, source: 'paginationPageSize' });
  });

  it('falls back to initialState when paginationPageSize is absent', () => {
    // Arrange
    const options: Partial<GridOptions> = {
      initialState: { pagination: { page: 2, pageSize: 25 } },
    };

    // Act
    const result = resolveEffectivePageSize(options);

    // Assert
    expect(result).toEqual({ pageSize: 25, source: 'initialState' });
  });

  it("falls back to AG Grid's default when nothing usable is supplied", () => {
    // Arrange
    const options: Partial<GridOptions> = {};

    // Act
    const result = resolveEffectivePageSize(options);

    // Assert
    expect(result).toEqual({ pageSize: AG_GRID_DEFAULT_PAGE_SIZE, source: 'default' });
  });

  it.each([
    ['zero', 0],
    ['negative', -1],
    ['fractional', 2.5],
    ['NaN', Number.NaN],
  ])('skips a %s paginationPageSize and falls through to initialState', (_label, bad) => {
    // Arrange
    const options: Partial<GridOptions> = {
      paginationPageSize: bad as number,
      initialState: { pagination: { pageSize: 30 } },
    };

    // Act
    const result = resolveEffectivePageSize(options);

    // Assert
    expect(result).toEqual({ pageSize: 30, source: 'initialState' });
  });

  it('falls through to the default when every candidate is unusable', () => {
    // Arrange
    const options: Partial<GridOptions> = {
      paginationPageSize: -1,
      initialState: { pagination: { pageSize: 0 } },
    };

    // Act
    const result = resolveEffectivePageSize(options);

    // Assert
    expect(result).toEqual({ pageSize: AG_GRID_DEFAULT_PAGE_SIZE, source: 'default' });
  });
});

// ─── Example-based tests: override reporting ─────────────────────────────────

describe('resolvePaginationOptions — override reporting', () => {
  it('reports a cacheBlockSize that disagreed with the page size', () => {
    // Arrange — exactly what every consumer screen passes today
    const options: Partial<GridOptions> = {
      rowModelType: 'serverSide',
      pagination: true,
      paginationPageSize: 20,
      cacheBlockSize: 10,
      maxBlocksInCache: 1,
    };

    // Act
    const { decision } = resolvePaginationOptions(options);

    // Assert
    expect(decision.action).toBe('align');
    if (decision.action !== 'align') return;
    expect(decision.overridden).toEqual([
      { option: 'cacheBlockSize', suppliedValue: 10, appliedValue: 20 },
    ]);
  });

  it('reports a maxBlocksInCache that disagreed with one-page retention', () => {
    // Arrange
    const options: Partial<GridOptions> = {
      rowModelType: 'serverSide',
      pagination: true,
      paginationPageSize: 20,
      maxBlocksInCache: 5,
    };

    // Act
    const { decision } = resolvePaginationOptions(options);

    // Assert
    if (decision.action !== 'align') throw new Error('expected align');
    expect(decision.overridden).toEqual([
      { option: 'maxBlocksInCache', suppliedValue: 5, appliedValue: 1 },
    ]);
  });

  it('reports nothing when the consumer already supplied matching values', () => {
    // Arrange
    const options: Partial<GridOptions> = {
      rowModelType: 'serverSide',
      pagination: true,
      paginationPageSize: 20,
      cacheBlockSize: 20,
      maxBlocksInCache: 1,
    };

    // Act
    const { decision } = resolvePaginationOptions(options);

    // Assert — nothing was changed out from under them, so nothing to warn about
    if (decision.action !== 'align') throw new Error('expected align');
    expect(decision.overridden).toEqual([]);
  });

  it('reports nothing when the consumer supplied neither option', () => {
    // Arrange
    const options: Partial<GridOptions> = {
      rowModelType: 'serverSide',
      pagination: true,
      paginationPageSize: 20,
    };

    // Act
    const { decision } = resolvePaginationOptions(options);

    // Assert
    if (decision.action !== 'align') throw new Error('expected align');
    expect(decision.overridden).toEqual([]);
  });
});

// ─── Example-based tests: non-interference ──────────────────────────────────

describe('resolvePaginationOptions — non-interference', () => {
  it('leaves every unrelated option untouched', () => {
    // Arrange
    const datasource = { getRows: () => {} };
    const options: Partial<GridOptions> = {
      rowModelType: 'serverSide',
      pagination: true,
      paginationPageSize: 20,
      paginationPageSizeSelector: [10, 20, 50],
      serverSideDatasource: datasource as never,
      suppressCellFocus: true,
    };

    // Act
    const { options: resolved } = resolvePaginationOptions(options);

    // Assert
    expect(resolved.paginationPageSizeSelector).toEqual([10, 20, 50]);
    expect(resolved.serverSideDatasource).toBe(datasource);
    expect(resolved.suppressCellFocus).toBe(true);
    expect(resolved.rowModelType).toBe('serverSide');
  });

  it('never returns the caller its own object back', () => {
    // Arrange
    const options: Partial<GridOptions> = { rowModelType: 'clientSide' };

    // Act
    const { options: resolved } = resolvePaginationOptions(options);

    // Assert
    expect(resolved).not.toBe(options);
    expect(resolved).toEqual(options);
  });
});

// ─── Property-based tests ───────────────────────────────────────────────────

describe('resolvePaginationOptions — properties', () => {
  // Feature: datagrid-pagination-sync, Property 1: resolved block size always equals the effective page size
  it('P1: block size equals page size for any supplied block size', () => {
    fc.assert(
      fc.property(alignableOptions(), (options) => {
        const { options: resolved, decision } = resolvePaginationOptions(options);
        expect(decision.action).toBe('align');
        expect(resolved.cacheBlockSize).toBe(options.paginationPageSize);
      }),
      PROPERTY_RUNS,
    );
  });

  // Feature: datagrid-pagination-sync, Property 2: resolution is idempotent
  it('P2: resolving twice yields the same options as resolving once', () => {
    fc.assert(
      fc.property(alignableOptions(), (options) => {
        const once = resolvePaginationOptions(options).options;
        const twice = resolvePaginationOptions(once).options;
        expect(twice).toEqual(once);
      }),
      PROPERTY_RUNS,
    );
  });

  // Feature: datagrid-pagination-sync, Property 3: client-side options pass through unchanged
  it('P3: client-side row models are returned structurally identical', () => {
    fc.assert(
      fc.property(
        fc.record({
          rowModelType: fc.constantFrom<'clientSide' | undefined>('clientSide', undefined),
          pagination: fc.boolean(),
          paginationPageSize: realisticPageSize(),
          cacheBlockSize: fc.option(realisticPageSize(), { nil: undefined }),
        }),
        (options) => {
          const { options: resolved, decision } = resolvePaginationOptions(options);
          expect(decision).toEqual({ action: 'skip', reason: 'client-side' });
          expect(resolved).toEqual(options);
        },
      ),
      PROPERTY_RUNS,
    );
  });

  // Feature: datagrid-pagination-sync, Property 4: retention is always exactly one page
  it('P4: an aligned grid always retains exactly one block', () => {
    fc.assert(
      fc.property(alignableOptions(), (options) => {
        const { options: resolved } = resolvePaginationOptions(options);
        expect(resolved.maxBlocksInCache).toBe(PAGINATED_MAX_BLOCKS_IN_CACHE);
      }),
      PROPERTY_RUNS,
    );
  });

  // Feature: datagrid-pagination-sync, Property 5: the resolver is total
  it('P5: never throws, for any input at all', () => {
    fc.assert(
      fc.property(fc.anything(), (anything) => {
        expect(() => resolvePaginationOptions(anything as Partial<GridOptions>)).not.toThrow();
      }),
      PROPERTY_RUNS,
    );
  });

  // Feature: datagrid-pagination-sync, Property 5: the resolver is total
  it('P5: never throws for unusable page sizes, and always yields a positive block size', () => {
    fc.assert(
      fc.property(blockFetchingRowModel(), unusablePageSize(), (model, badSize) => {
        const { options: resolved } = resolvePaginationOptions({
          rowModelType: model,
          pagination: true,
          paginationPageSize: badSize as number,
        });
        expect(resolved.cacheBlockSize).toBe(AG_GRID_DEFAULT_PAGE_SIZE);
        expect(resolved.cacheBlockSize as number).toBeGreaterThan(0);
      }),
      PROPERTY_RUNS,
    );
  });

  // Feature: datagrid-pagination-sync, Property 6: input is never mutated
  it('P6: the input object is never mutated', () => {
    fc.assert(
      fc.property(alignableOptions(), (options) => {
        const snapshot = JSON.parse(JSON.stringify(options));
        resolvePaginationOptions(options);
        expect(JSON.parse(JSON.stringify(options))).toEqual(snapshot);
      }),
      PROPERTY_RUNS,
    );
  });

  // Feature: datagrid-pagination-sync, Property 7: only the two block options ever change
  it('P7: no option other than cacheBlockSize and maxBlocksInCache is altered', () => {
    fc.assert(
      fc.property(alignableOptions(), (options) => {
        const { options: resolved } = resolvePaginationOptions(options);
        const ignored = new Set(['cacheBlockSize', 'maxBlocksInCache']);
        for (const key of Object.keys(options) as Array<keyof typeof options>) {
          if (ignored.has(key as string)) continue;
          expect(resolved[key]).toEqual(options[key]);
        }
      }),
      PROPERTY_RUNS,
    );
  });
});
