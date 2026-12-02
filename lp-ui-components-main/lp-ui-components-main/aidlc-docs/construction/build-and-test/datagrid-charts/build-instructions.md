# Build Instructions — DataGrid Integrated Charts (`0.3.0`)

## Prerequisites
- Node 22 (as in `.github/workflows/dev-storybook-pipeline.yml`), npm
- Access to `@fortawesome` (FontAwesome token) and `npm.pkg.github.com` (GitHub token) — same as today
- **`VITE_AG_GRID_LICENSE_KEY`** — the AG Grid Enterprise (Grid + Charts bundle) key. Local: `.env` (gitignored).
  CI: repository secret. Without it, grids and charts show a trial watermark and a console banner.

## Steps

```bash
npm ci                     # installs ag-charts-enterprise@14.0.2 (exact pin) from the lock file
npx tsc --noEmit           # type check
npm run build              # ES + CJS modules, .d.ts, IIFE global bundle
```

## Verify the build

| Check | How | Expected |
|---|---|---|
| Build succeeds | `npm run build` | `built in …`, no `error TS`, no `INEFFECTIVE_DYNAMIC_IMPORT` |
| Charts chunk is lazy | Find the `dist/main.esm-*.js` chunk containing `AgChartsEnterpriseModule`; search `dist/*.js` for `from "./<that chunk>"` | No static importers; one `import("./<chunk>")` in the `DataGridWebComponent-*.js` chunk |
| Public types | `dist/components/molecules/DataGrid/types.d.ts` | Contains `charts?`, `chartAllRows?`, `selectionAggregation?`, `onChartsError?` |
| Version | `package.json` | `0.3.0` |

## Expected warnings
- Rollup chunk-size warnings for the DataGrid and charts chunks (pre-existing pattern: ag-grid is bundled).
- The IIFE `lp-ui-common.global.js` inlines everything (~7 MB); no consumer uses it (Q18a = C).

## Troubleshooting
- **`Cannot find module 'ag-charts-enterprise'`** — run `npm ci`; the package must be in `dependencies`, not optional.
- **Two AG Charts licence banners / watermark** — `VITE_AG_GRID_LICENSE_KEY` missing at build time (it is inlined by
  `define` in `vite.config.ts`).
