# Unit Dependency Matrix — DataGrid Pagination Block-Size Sync

**Created**: 2026-08-03

---

## Dependency Matrix

| Unit | Depends on | Depended on by | Dependency kind |
|---|---|---|---|
| Unit 1 — `datagrid-pagination-sync-library` | — | Unit 2 | — |
| Unit 2 — `datagrid-pagination-sync-consumers` | Unit 1 | — | **Build-time**: published npm package version |

Single edge, single direction, no cycles.

## The Dependency in Detail

Unit 2 consumes two things Unit 1 produces:

1. **Behavior** — `cacheBlockSize` and `maxBlocksInCache` becoming grid-controlled. Unit 2 deletes the consumer code
   that currently sets these. If that deletion lands while `0.1.39` is still installed, nothing supplies a block size
   and AG Grid falls back to its documented default of **100** — every page would fetch 100 rows. This is the failure
   mode NFR-07 exists to prevent.
2. **Interface** — the `onPageSizeChanged` and `onPageChanged` props. Referencing them against `0.1.39` is a
   TypeScript compile error, so this half of the dependency fails loudly rather than silently.

Failure mode 1 is the dangerous one: it is silent at compile time and only visible as a 100-row fetch at runtime.

## Ordering Constraint

**Satisfied 2026-08-03 via yalc, not a registry publish** (user decision — see "Release Gate" below).

```
Unit 1 implemented and verified
        |
        v
lp-ui-components@0.2.0 -> local yalc store
        |
        +---------------------------+
        |                           |
        v                           v
lp.sharedservice.ui            LP.Invoice.UI
yalc add (linked 0.2.0)        yalc add (linked 0.2.0)
        |                           |
        v                           v
migrate 3 screens              migrate 2 screens
                                    + update 2 test files
        |                           |
        +---------------------------+
                    |
                    v
        Build and Test, both repos
        + manual audit-log verification
```

The two consumer repositories are independent of each other and may proceed in parallel now that both are linked.

## Release Gate — yalc link (2026-08-03)

The gate was closed with a local link rather than a registry publish, at the user's request:

| Step | Command | Result |
|---|---|---|
| Push to local store | `yalc publish` in `lp-ui-components` | `@procurementpartners/lp-ui-components@0.2.0 published in store` — `prepublishOnly` rebuilt `dist` first |
| Link consumer 1 | `yalc add` in `lp.sharedservice.ui` | linked `0.2.0` |
| Link consumer 2 | `yalc add` in `LP.Invoice.UI` | linked `0.2.0` |

**Verified after linking**: both consumers resolve version `0.2.0`, and `onPageSizeChanged` is present in
`node_modules/@procurementpartners/lp-ui-components/dist/components/molecules/DataGrid/types.d.ts`. The build-time
dependency is therefore genuinely satisfied — Unit 2 can proceed.

### ⚠️ These link artifacts must not be committed

`yalc add` rewrote both consumers' `package.json`:

```diff
- "@procurementpartners/lp-ui-components": "^0.1.39",
+ "@procurementpartners/lp-ui-components": "file:.yalc/@procurementpartners/lp-ui-components",
```

and created `.yalc/` plus `yalc.lock` in each. **Neither path is in either repo's `.gitignore`**, and both show as
untracked in `git status`. Committing them would break CI and every other developer, because `file:.yalc/...` cannot
resolve outside this machine.

Before Unit 2 is committed, either:
- add `.yalc/` and `yalc.lock` to both `.gitignore` files and revert the two `package.json` changes at commit time, or
- run `yalc remove @procurementpartners/lp-ui-components` in both consumers once `0.2.0` reaches the registry, which
  restores the semver range automatically.

Unrelated pre-existing modifications also sit in the `LP.Invoices` working tree (several `SharedService` C# files and
an untracked `AuditVisibilityResolver.cs`). Unit 2 commits must stage specific files rather than `git add .`.

## Coordination Points

| Point | Owner | Rule |
|---|---|---|
| `DataGrid` prop contract | Unit 1 | Frozen once Unit 1 is approved. A change after that forces Unit 2 rework. |
| Package version `0.2.0` | Unit 1 | Must be published before any Unit 2 work begins |
| Retention semantics | Unit 1 | One page cached; consumers must not reintroduce `maxBlocksInCache` |

## Shared State

None. Verified in Step 9.6:

| Check | Result |
|---|---|
| Shared database schema or table between units | None — neither unit touches persistence |
| Queue or event-bus topic with producer ≠ consumer | None — no async messaging in scope |
| `Integration_Spec` required | No — no shared state to assemble |
| `Interface_Registry` entry required | No — see determination below |

**Interface_Registry determination**: the cross-unit surface is the `DataGrid` prop contract, which is a compile-time
TypeScript interface. `integration-contracts.md` expects `schema-path` to reference OpenAPI 3.x, Avro or JSON Schema,
and expects runtime provider and consumer contract tests. Neither fits a typed prop surface whose violations are caught
by the compiler — a stricter guarantee than a runtime contract test. The contract is governed instead by the generated
`.d.ts` declarations, the library's own tests on the provider side, and the consumer test suites. Recorded as a
documented non-applicability rather than a deferral, because the blocking conditions never trigger.

## Rollback

| Scenario | Action |
|---|---|
| Library defect found after publish | Pin consumers back to `0.1.39`. Their old wiring still works, since `0.1.39` ignores the new props. |
| One screen misbehaves after migration | Revert that screen's commit; the other four are unaffected |
| Wrong decision about retention | `maxBlocksInCache` is an `@initial` AG Grid option, so a change requires a library release — not a consumer hotfix. Worth noting as the least reversible decision in this change. |
