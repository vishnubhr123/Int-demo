# Unit of Work — SplitActionButton

> Decomposition strategy: split by Functional_Requirement with each unit owning a full
> vertical slice (`.kiro/steering/decomposition-strategy.md`). This feature is one
> user-visible capability on a single layer (UI), so it is a single vertical-slice unit.
> Size check against `.kiro/steering/unit-sizing-guardrails.md`: stories=4 (≤ 8 soft, ≤ 10
> hard); bounded contexts=1; layers=1 (UI). Within all thresholds — no split required.
> Feature-scoped filename (the generic `unit-of-work.md` belongs to the DataGrid Design
> System Alignment feature and is not touched here).

## Summary

| Unit | Name | FRs | Stories | Layer | unitType | Dependencies |
|------|------|-----|---------|-------|----------|--------------|
| U1 | split-action-button | FR-1…FR-6, NFR-1…NFR-4 | 4 | UI | Vertical_Slice | None |

## Unit U1 — split-action-button

- **Directory**: `src/components/atoms/SplitActionButton/`
- **Type**: Vertical_Slice
- **Layers**: UI
- **Bounded context**: UI component library (single)
- **Stories**: US-1, US-2, US-3, US-4
- **Adjacent units**: none (no cross-unit shared state; reuses `Button` and `DropdownMenu`
  through their stable public contracts)

### Deliverables (all shipped)
| File | Purpose |
|------|---------|
| `types.ts` | `SplitActionButtonProps`, `SplitActionItem`, `SplitActionSeparator`, `SplitActionEntry` |
| `SplitActionButton.tsx` | React component + fused CSS |
| `SplitActionButtonWebComponent.ts` | `<lp-split-action-button>` Custom Element |
| `register.ts` | WC side-effect auto-registration |
| `index.ts` | Barrel (React + WC exports) |
| `SplitActionButton.stories.tsx` | React stories (`Atoms/Button` → Split Actions) |
| `SplitActionButtonWebComponent.stories.tsx` | WC stories (`Atoms/Button/Web Component`) |

### Wiring (all shipped)
- `src/index.ts` — `export * from './components/atoms/SplitActionButton'`
- `src/global.ts` — import + `registerSplitActionButtonElement()`
- `vite.config.ts` — module entry `SplitActionButton` + side-effect `split-action-button.register`
- `package.json` — `./SplitActionButton` export, `./split-action-button` WC export, `sideEffects` glob

### Verification (Definition of Done)
- `npx tsc --noEmit` → exit 0.
- `npm test` → 31 files, 421 passed, 0 failed.
- `npm run build` → exit 0; emits `dist/SplitActionButton.*` and `dist/split-action-button.register.*`.
- `npm run build-storybook` → success; story ids `atoms-button--split-actions` and
  `atoms-button-web-component--split-action-web-component` present in `storybook-static/index.json`.

### Known carryover
- `npm run lint` is broken repo-wide (ESLint v10 vs legacy `.eslintrc` + `--ext`),
  pre-existing and unrelated to this unit; left untouched.
