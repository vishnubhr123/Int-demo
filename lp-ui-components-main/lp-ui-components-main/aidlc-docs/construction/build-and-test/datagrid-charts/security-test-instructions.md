# Security Test Instructions — DataGrid Integrated Charts

## Dependency scan (SECURITY-10)

```bash
npm audit --omit=dev     # production dependencies — what consumers install
npm audit                # full tree, including build tooling
```

Measured 2026-10-08:
- `npm audit --omit=dev` → **0 vulnerabilities**.
- `npm audit` → 10 (1 low, 3 moderate, 6 high), all in build/dev tooling (`brace-expansion`, `browserslist`,
  `esbuild`, `nanoid`, `postcss`, `source-map-js`, `undici`). Pre-existing before this feature; not shipped to
  consumers. Track separately; do not run `npm audit fix` as part of this release (it changes unrelated versions).

## Supply chain
- `ag-charts-enterprise` pinned exactly to `14.0.2` (matches `ag-grid-enterprise@36.0.2` optionalDependencies);
  lock file committed. Sourced from the npm registry.
- No undeclared packages imported (the theme type is taken from `ag-grid-community`, not `ag-charts-types`).

## Input validation (SECURITY-05)
Covered by unit and property tests: `charts`, `chartTypes`, `chartAllRows` and `selectionAggregation` values from
untrusted sources are validated against an allowlist / strict equality and never passed through to AG Grid
(`resolveChartOptions.test.ts` P1, P4; `selectionAggregation.test.ts`).

## Fail-safe (SECURITY-15)
Chart-chunk load failure → grid still renders, error logged, `onChartsError` / `charts-error`; no unhandled rejection
(`DataGridCharts.test.tsx`, `DataGridWebComponentCharts.test.ts`, `loadChartModules.test.ts`).

## Licence key
The AG Grid key is inlined into the client bundle at build time — by AG Grid's design it is not a secret, but it must
not be committed (`.env` is gitignored) and should come from a CI secret.
