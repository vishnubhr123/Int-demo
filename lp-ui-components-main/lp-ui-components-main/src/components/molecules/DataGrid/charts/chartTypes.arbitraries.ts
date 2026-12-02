/**
 * Shared fast-check generators for chart-config property tests (PBT-07).
 * Test-only module.
 */
import fc from 'fast-check';
import { ALLOWED_CHART_TYPES, CHART_TYPE_ALIASES, type CanonicalChartType } from './chartTypes';

/** A canonical, allowlisted chart type id. */
export const arbAllowedChartType: fc.Arbitrary<CanonicalChartType> = fc.constantFrom(...ALLOWED_CHART_TYPES);

/** An alias accepted by AG Grid (`groupedColumn`, `groupedBar`, `doughnut`). */
export const arbAliasChartType: fc.Arbitrary<string> = fc.constantFrom(...Object.keys(CHART_TYPE_ALIASES));

/** A string that is neither an allowlisted id nor an alias (includes near-misses and prototype keys). */
export const arbUnknownChartTypeString: fc.Arbitrary<string> = fc
  .oneof(
    fc.string(),
    fc.constantFrom('Bar', 'PIE', 'bar ', 'chart', '__proto__', 'constructor', 'toString', 'hasOwnProperty'),
  )
  .filter((s) => !(ALLOWED_CHART_TYPES as readonly string[]).includes(s) && !Object.hasOwn(CHART_TYPE_ALIASES, s));

/** A non-string value that might arrive from an untyped backend payload. */
export const arbNonStringValue: fc.Arbitrary<unknown> = fc.oneof(
  fc.integer(),
  fc.boolean(),
  fc.constant(null),
  fc.constant(undefined),
  fc.object(),
  fc.array(fc.string(), { maxLength: 3 }),
);

/** Any entry a consumer could put in `chartTypes`. */
export const arbChartTypeEntry: fc.Arbitrary<unknown> = fc.oneof(
  { weight: 4, arbitrary: arbAllowedChartType },
  { weight: 1, arbitrary: arbAliasChartType },
  { weight: 2, arbitrary: arbUnknownChartTypeString },
  { weight: 1, arbitrary: arbNonStringValue },
);

/** A `chartTypes` array with mixed valid, alias and invalid entries. */
export const arbChartTypesList: fc.Arbitrary<unknown[]> = fc.array(arbChartTypeEntry, { maxLength: 30 });

/** A `charts` prop value of any shape, valid or not. */
export const arbChartsProp: fc.Arbitrary<unknown> = fc.oneof(
  fc.constant(undefined),
  fc.constant(null),
  fc.boolean(),
  fc.record({ chartTypes: arbChartTypesList }),
  fc.constant({}),
  fc.record({ chartTypes: arbNonStringValue }),
  fc.string(),
  fc.integer(),
  fc.array(arbChartTypeEntry, { maxLength: 5 }),
);
