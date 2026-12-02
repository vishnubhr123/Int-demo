# Build Instructions — DataEntryGrid

> Feature: generic schema-driven grid (Units `data-entry-grid-core`, `-semantics`, `-preset-wc`).

## Prerequisites
- Node + npm (per repo `.npmrc` / engines).
- `npm install` completed.

## Type check
```bash
npx tsc --noEmit
```
Expected: exit 0, no errors.

## Production build
```bash
npm run build
```
Expected: exit 0. Emits (among the existing artifacts):
- `dist/DataEntryGrid.js` / `dist/DataEntryGrid.cjs` + `dist/DataEntryGrid.d.ts`
- `dist/data-entry-grid.register.js` / `.cjs` (Web Component side-effect entry)
- `dist/DataEntryGridWebComponent-*.js` / `.cjs` (lazy WC chunk)
- Unchanged invoice artifacts: `dist/LineItemEditor.*`, `dist/line-item-editor.register.*`

## Import paths (consumers)
- React: `import { DataEntryGrid } from '@procurementpartners/lp-ui-components'` or `'.../DataEntryGrid'`.
- Web Component: `import '@procurementpartners/lp-ui-components/data-entry-grid'` then use `<lp-data-entry-grid>` and set `.fields` / `.rows` / `.semantics` as JS properties.
- Invoice (unchanged): `import { ItemsTabPanel, LineItemEditor } from '...'`.

## Version
- `package.json` bumped to `0.3.0` (minor — new feature, backward compatible). CHANGELOG updated under Unreleased.
