import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { resolveChartOptions, CHARTS_OFF_SIGNATURE, CHART_CONTEXT_MENU_ITEMS } from './resolveChartOptions';
import type { ResolvedCharts } from './resolveChartOptions';
import { LP_GRID_CHART_THEME } from './chartTheme';
import { ALLOWED_CHART_TYPES, CHART_TYPE_ALIASES, normalizeChartType, type CanonicalChartType } from './chartTypes';
import {
  arbAllowedChartType,
  arbChartTypesList,
  arbChartsProp,
  arbNonStringValue,
  arbUnknownChartTypeString,
} from './chartTypes.arbitraries';

/** Narrows a resolved result to the "on" case, failing the test otherwise. */
function on(r: ResolvedCharts): Extract<ResolvedCharts, { status: 'on' }> {
  if (r.status !== 'on') throw new Error('expected charts on');
  return r;
}

/** Minimal context-menu params: a grid with two data columns and rows. */
function fakeParams(rowCount = 2) {
  return {
    api: {
      getAllDisplayedColumns: () => [{ getColId: () => 'region' }, { getColId: () => 'beds' }],
      getDisplayedRowCount: () => rowCount,
      getCellRanges: () => null,
      createRangeChart: () => undefined,
    },
  } as unknown as Parameters<Extract<ResolvedCharts, { status: 'on' }>['gridOptions']['getContextMenuItems']>[0];
}

/** Flattens `chartGroupsDef` back into a list of ids, in group order. */
function flattenGroups(def: Record<string, readonly string[] | undefined>): string[] {
  return Object.values(def).flatMap((ids) => ids ?? []);
}

// ─── Example-based tests ──────────────────────────────────────────────

describe('resolveChartOptions — examples', () => {
  it.each([undefined, null, false])('BR-01: %s → off with no issues', (value) => {
    expect(resolveChartOptions(value)).toEqual({ status: 'off', signature: CHARTS_OFF_SIGNATURE, issues: [] });
  });

  it('BR-02: true → every chart type', () => {
    const r = resolveChartOptions(true);
    expect(r.status).toBe('on');
    if (r.status !== 'on') return;
    expect(r.chartTypes).toEqual([...ALLOWED_CHART_TYPES]);
    expect(r.chartTypes).toHaveLength(35);
    expect(r.issues).toEqual([]);
  });

  it('BR-02: object without chartTypes → every chart type', () => {
    const r = resolveChartOptions({});
    expect(r.status === 'on' && r.chartTypes).toEqual([...ALLOWED_CHART_TYPES]);
  });

  it('Facilities set → only the bar, scatter, specialized and pie groups', () => {
    const r = resolveChartOptions({
      chartTypes: ['bar', 'stackedBar', 'normalizedBar', 'scatter', 'bubble', 'heatmap', 'pie', 'donut'],
    });
    if (r.status !== 'on') throw new Error('expected on');
    expect(r.gridOptions.chartToolPanelsDef?.settingsPanel.chartGroupsDef).toEqual({
      barGroup: ['bar', 'stackedBar', 'normalizedBar'],
      pieGroup: ['pie', 'donut'],
      scatterGroup: ['scatter', 'bubble'],
      specializedGroup: ['heatmap'],
    });
  });

  it('BR-12: every type allowed → AG Grid native menu and picker (no chartToolPanelsDef)', () => {
    for (const charts of [true, {}, { chartTypes: [...ALLOWED_CHART_TYPES] }]) {
      const r = resolveChartOptions(charts);
      if (r.status !== 'on') throw new Error('expected on');
      expect(r.gridOptions.chartToolPanelsDef).toBeUndefined();
      expect(r.gridOptions.getContextMenuItems(fakeParams())[3]).toBe('chartRange');
    }
  });

  it('BR-12: restricted types → LP Chart Range item that keeps the Line submenu', () => {
    const r = resolveChartOptions({ chartTypes: ['line', 'stackedLine', 'funnel', 'pyramid'] });
    if (r.status !== 'on') throw new Error('expected on');
    const item = r.gridOptions.getContextMenuItems(fakeParams())[3] as {
      name: string;
      subMenu: { name: string; subMenu: { name: string }[] }[];
    };
    expect(item.name).toBe('Chart Range');
    expect(item.subMenu.map((g) => [g.name, g.subMenu.map((t) => t.name)])).toEqual([
      ['Line', ['Line', 'Stacked']],
      ['Funnel', ['Funnel', 'Pyramid']],
    ]);
  });

  it('aliases are normalised', () => {
    const r = resolveChartOptions({ chartTypes: ['groupedColumn', 'doughnut', 'groupedBar'] });
    expect(r.status === 'on' && r.chartTypes).toEqual(['column', 'bar', 'donut']);
  });

  it('BR-04: unknown ids are dropped and reported', () => {
    const r = resolveChartOptions({ chartTypes: ['pie', 'banana', 3] });
    if (r.status !== 'on') throw new Error('expected on');
    expect(r.chartTypes).toEqual(['pie']);
    expect(r.issues).toEqual([
      { kind: 'unknown-chart-type', value: 'banana' },
      { kind: 'unknown-chart-type', value: 3 },
    ]);
  });

  it('BR-05: empty list → off', () => {
    expect(resolveChartOptions({ chartTypes: [] })).toEqual({
      status: 'off',
      signature: CHARTS_OFF_SIGNATURE,
      issues: [{ kind: 'no-valid-chart-types' }],
    });
  });

  it('BR-05: only invalid ids → off with each reported', () => {
    const r = resolveChartOptions({ chartTypes: ['x', '__proto__'] });
    expect(r.status).toBe('off');
    expect(r.issues.map((i) => i.kind)).toEqual(['unknown-chart-type', 'unknown-chart-type', 'no-valid-chart-types']);
  });

  it.each(['yes', 1, ['bar'], new Date()])('BR-06: charts = %s → off, invalid-config', (value) => {
    const r = resolveChartOptions(value);
    expect(r.status).toBe('off');
    expect(r.issues[0]?.kind).toBe('invalid-config');
  });

  it('BR-06: chartTypes not an array → off, invalid-config', () => {
    const r = resolveChartOptions({ chartTypes: 'bar' });
    expect(r.status).toBe('off');
    expect(r.issues).toEqual([{ kind: 'invalid-config', value: 'bar' }]);
  });

  it('E6: grid options for a chart grid', () => {
    const r = resolveChartOptions(true);
    if (r.status !== 'on') throw new Error('expected on');
    expect(r.gridOptions.enableCharts).toBe(true);
    expect(r.gridOptions.cellSelection).toBe(true);
    expect(r.gridOptions.suppressCellFocus).toBe(false);
    expect(r.gridOptions.enableCellTextSelection).toBe(false);
  });

  it('BR-13 / BR-50: by default → Copy, Copy with Headers, separator, Chart Range, Export', () => {
    const r = resolveChartOptions(true);
    if (r.status !== 'on') throw new Error('expected on');
    expect(r.chartAllRows).toBe(false);
    expect(r.gridOptions.getContextMenuItems(fakeParams())).toEqual([
      'copy',
      'copyWithHeaders',
      'separator',
      'chartRange',
      'export',
    ]);
    // A caller mutating the returned array must not change later menus.
    r.gridOptions.getContextMenuItems(fakeParams()).pop();
    expect(r.gridOptions.getContextMenuItems(fakeParams())).toEqual([...CHART_CONTEXT_MENU_ITEMS]);
  });

  it('BR-50: chartAllRows true puts "Chart All Rows" between Chart Range and Export', () => {
    const r = resolveChartOptions({ chartAllRows: true });
    if (r.status !== 'on') throw new Error('expected on');
    expect(r.chartAllRows).toBe(true);
    const items = r.gridOptions.getContextMenuItems(fakeParams());
    expect(items.slice(0, 4)).toEqual(['copy', 'copyWithHeaders', 'separator', 'chartRange']);
    expect((items[4] as { name: string }).name).toBe('Chart All Rows');
    expect(items[5]).toBe('export');
  });

  it.each([false, undefined, 'yes', 1, null])('BR-51: chartAllRows = %s keeps the item off', (value) => {
    const r = resolveChartOptions({ chartAllRows: value });
    expect(r.status === 'on' && r.chartAllRows).toBe(false);
  });

  it('BR-65 / BR-66: only the LP chart theme is offered', () => {
    const r = resolveChartOptions(true);
    if (r.status !== 'on') throw new Error('expected on');
    expect(r.gridOptions.chartThemes).toEqual(['lp']);
    const lp = r.gridOptions.customChartThemes.lp as { baseTheme?: string; palette?: { fills?: string[] } };
    expect(lp.baseTheme).toBe('ag-default');
    expect(lp.palette?.fills?.[0]).toBe('#005390');
  });

  it('signature includes the all-rows flag', () => {
    expect(resolveChartOptions({ chartTypes: ['pie'] }).signature).toBe('charts:pie');
    expect(resolveChartOptions({ chartTypes: ['pie'], chartAllRows: true }).signature).toBe('charts:pie|all-rows');
  });

  it('GRID-209: dateFormat defaults to the shared theme and an unchanged signature', () => {
    const r = on(resolveChartOptions({ chartTypes: ['pie'] }));
    expect(r.signature).toBe('charts:pie');
    expect(r.gridOptions.customChartThemes.lp).toBe(LP_GRID_CHART_THEME);
    // A blank or non-string value is ignored the same way.
    expect(on(resolveChartOptions({ chartTypes: ['pie'], dateFormat: '  ' })).signature).toBe('charts:pie');
    expect(on(resolveChartOptions({ chartTypes: ['pie'], dateFormat: 7 })).signature).toBe('charts:pie');
  });

  it('GRID-209: a custom dateFormat gets its own theme and a signature suffix', () => {
    const r = on(resolveChartOptions({ chartTypes: ['pie'], dateFormat: 'DD/MM/YYYY' }));
    expect(r.signature).toBe('charts:pie|df:DD/MM/YYYY');
    const theme = r.gridOptions.customChartThemes.lp as {
      overrides: { pie: { series: { calloutLabel: { formatter: (p: { value: unknown }) => unknown } } } };
    };
    expect(theme).not.toBe(LP_GRID_CHART_THEME);
    expect(theme.overrides.pie.series.calloutLabel.formatter({ value: '2026-11-19' })).toBe('19/11/2026');
  });

  it('signature includes the download filename prefix', () => {
    expect(resolveChartOptions({ chartTypes: ['pie'], downloadFileName: 'orders' }).signature).toBe(
      'charts:pie|dl:orders',
    );
  });
});

describe('resolveChartOptions — download filename', () => {
  it('sets chartMenuItems when a non-empty downloadFileName is supplied', () => {
    const r = resolveChartOptions({ chartTypes: ['pie'], downloadFileName: 'facilities' });
    if (r.status !== 'on') throw new Error('expected on');
    expect(typeof r.gridOptions.chartMenuItems).toBe('function');
  });

  it('omits chartMenuItems when downloadFileName is absent or blank', () => {
    const noName = resolveChartOptions({ chartTypes: ['pie'] });
    const blank = resolveChartOptions({ chartTypes: ['pie'], downloadFileName: '   ' });
    if (noName.status !== 'on' || blank.status !== 'on') throw new Error('expected on');
    expect(noName.gridOptions.chartMenuItems).toBeUndefined();
    expect(blank.gridOptions.chartMenuItems).toBeUndefined();
  });
});

// ─── Property-based tests ─────────────────────────────────────────────

describe('resolveChartOptions — properties', () => {
  it('P1: output chart types are allowlisted, unique and in allowlist order', () => {
    fc.assert(
      fc.property(arbChartsProp, (charts) => {
        const r = resolveChartOptions(charts);
        if (r.status !== 'on') return;
        const order = r.chartTypes.map((id) => ALLOWED_CHART_TYPES.indexOf(id));
        expect(order.every((i) => i >= 0)).toBe(true);
        expect(new Set(r.chartTypes).size).toBe(r.chartTypes.length);
        expect([...order].sort((a, b) => a - b)).toEqual(order);
      }),
    );
  });

  it('P2: flattening chartGroupsDef gives back exactly the output chart types (round-trip)', () => {
    fc.assert(
      fc.property(arbChartsProp, (charts) => {
        const r = resolveChartOptions(charts);
        if (r.status !== 'on') return;
        const def = r.gridOptions.chartToolPanelsDef?.settingsPanel.chartGroupsDef;
        if (def === undefined) {
          // Omitted only when nothing is restricted: AG Grid then offers every chart type (BR-12).
          expect(r.chartTypes).toEqual([...ALLOWED_CHART_TYPES]);
          return;
        }
        expect(flattenGroups(def as Record<string, readonly string[]>)).toEqual(r.chartTypes);
        expect(r.chartTypes.length).toBeLessThan(ALLOWED_CHART_TYPES.length);
        // No empty groups are emitted.
        expect(Object.values(def).every((ids) => (ids as unknown[]).length > 0)).toBe(true);
      }),
    );
  });

  it('P3: signature is unchanged by shuffling or duplicating the list', () => {
    fc.assert(
      fc.property(arbChartTypesList, fc.integer({ min: 0, max: 1000 }), (list, seed) => {
        const shuffled = [...list].map((v, i) => ({ v, k: (i * 7919 + seed) % 1009 })).sort((a, b) => a.k - b.k);
        const variant = [...shuffled.map((x) => x.v), ...list.slice(0, 3)];
        expect(resolveChartOptions({ chartTypes: variant }).signature).toBe(
          resolveChartOptions({ chartTypes: list }).signature,
        );
      }),
    );
  });

  it('P4: a list with no valid id, or a malformed value, always resolves to off', () => {
    fc.assert(
      fc.property(fc.array(fc.oneof(arbUnknownChartTypeString, arbNonStringValue), { maxLength: 10 }), (junk) => {
        const r = resolveChartOptions({ chartTypes: junk });
        expect(r.status).toBe('off');
        expect(r.signature).toBe(CHARTS_OFF_SIGNATURE);
      }),
    );
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.integer(), fc.array(arbAllowedChartType)), (bad) => {
        expect(resolveChartOptions(bad).status).toBe('off');
      }),
    );
  });

  it('P5: resolving is deterministic and does not mutate its input', () => {
    fc.assert(
      fc.property(arbChartsProp, (charts) => {
        const before = structuredClone(charts);
        const a = resolveChartOptions(charts);
        const b = resolveChartOptions(charts);
        expect(charts).toEqual(before);
        expect(a.signature).toBe(b.signature);
        expect(a.status).toBe(b.status);
        expect(a.issues).toEqual(b.issues);
        if (a.status === 'on' && b.status === 'on') {
          expect(a.chartTypes).toEqual(b.chartTypes);
          expect(a.gridOptions.chartToolPanelsDef).toEqual(b.gridOptions.chartToolPanelsDef);
        }
      }),
    );
  });

  it('P10: signature changes if and only if the allowed set or the all-rows flag changes', () => {
    fc.assert(
      fc.property(arbChartTypesList, fc.boolean(), arbChartTypesList, fc.boolean(), (a, allA, b, allB) => {
        const ra = resolveChartOptions({ chartTypes: a, chartAllRows: allA });
        const rb = resolveChartOptions({ chartTypes: b, chartAllRows: allB });
        const sameSet = (x: ResolvedCharts, y: ResolvedCharts) =>
          x.status === 'on' && y.status === 'on'
            ? x.chartTypes.join() === y.chartTypes.join() && x.chartAllRows === y.chartAllRows
            : x.status === y.status;
        expect(ra.signature === rb.signature).toBe(sameSet(ra, rb));
      }),
    );
  });

  it('P6 (oracle): any subset of valid ids and aliases is preserved, normalised', () => {
    fc.assert(
      fc.property(
        fc.array(fc.oneof(arbAllowedChartType, fc.constantFrom(...Object.keys(CHART_TYPE_ALIASES))), {
          minLength: 1,
          maxLength: 20,
        }),
        (list) => {
          const expected = ALLOWED_CHART_TYPES.filter((id) =>
            list.some((entry) => normalizeChartType(entry) === id),
          ) as CanonicalChartType[];
          const r = resolveChartOptions({ chartTypes: list });
          expect(r.status === 'on' && r.chartTypes).toEqual(expected);
          expect(r.issues).toEqual([]);
        },
      ),
    );
  });
});
