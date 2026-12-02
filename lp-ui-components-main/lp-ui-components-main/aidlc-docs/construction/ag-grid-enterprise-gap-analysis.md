# Gap Analysis — AG Grid Enterprise Migration

## Analysis Summary

Requirements verified against actual implementation. Found **4 gaps** (2 documentation stale text, 1 missing wiring, 1 functional bug).

---

## FR-1: Package Migration ⚠️ Documentation Gap

| Criterion | Status | Notes |
|-----------|--------|-------|
| `ag-grid-community` removed from dependencies | ❌ Doc gap | AG Grid REQUIRES both packages. Community stays, enterprise is additive. Requirement text is wrong — code is correct. |
| `ag-grid-enterprise` added | ✅ | ^35.3.1 |
| `ag-grid-react` remains | ✅ | ^35.3.1 |
| Community modules continue to work | ✅ | All 14 modules still registered |
| Enterprise LicenseManager available | ✅ | Imported in license.ts |
| Build compiles | ✅ | 0 errors |
| All existing tests pass | ✅ | 69/69 |

**Action needed**: Update FR-1 text to say "ag-grid-community REMAINS (required by enterprise)" instead of "removed."

---

## FR-2: License Key Configuration ✅ Complete

| Criterion | Status |
|-----------|--------|
| license.ts reads env var at build time | ✅ |
| Side-effect import in DataGrid | ✅ |
| .env.example documents the var | ✅ |
| No setAgGridLicenseKey exported | ✅ |
| No watermark with valid key | ✅ (requires actual key to verify) |

---

## FR-3: Column Tool Panel ⚠️ Missing Wiring

| Criterion | Status | Notes |
|-----------|--------|-------|
| `columnPanel` prop on DataGridProps | ✅ | `ColumnPanelConfig \| boolean` |
| `true` enables basic panel | ✅ | |
| ColumnPanelConfig allows drag-to-reorder | ❌ Gap | `allowDragFromColumnsToolPanel` defined in type but NOT passed to `toolPanelParams` |
| Integrates with toolbar showColumns | ✅ | Opens/closes via api.openToolPanel |
| Design-system token styling | ❌ Gap (NFR-5) | No custom theming applied to panel |
| Accessible (keyboard nav, aria) | ⚠️ Partial | AG Grid provides built-in accessibility; no custom aria added |

**Action needed**: Wire `panelConfig.allowDragFromColumnsToolPanel` to `toolPanelParams` in the sideBarConfig memo.

---

## FR-4: Column Menu ✅ Complete

| Criterion | Status |
|-----------|--------|
| `enableColumnMenu` prop | ✅ |
| Enterprise menu with tabs | ✅ (`columnMenu: 'new'`) |
| Columns tab with checkboxes | ✅ (provided by AG Grid enterprise) |
| Floating filters unaffected | ✅ |
| Design-system styling | ❌ Gap (NFR-5) | Same as FR-3 |

---

## FR-5: Server-Side Filtering 🔴 Functional Bug

| Criterion | Status | Notes |
|-----------|--------|-------|
| `serverSideFiltering` prop | ✅ | |
| Client-side filter suppressed | ❌ **BUG** | `isExternalFilterPresent`/`doesExternalFilterPass` does NOT suppress column-level filters. Column filters still hide rows. |
| Filter UI still renders | ✅ | |
| `onFilterChanged` fires | ✅ | |
| Works with all filter types | ❌ | Bug means it doesn't work correctly with any type |

**Root cause**: AG Grid's external filter is an ADDITIONAL filter checked after column filters. When `doesExternalFilterPass` returns `true`, column filters have already hidden rows. The external filter never gets to "allow" them back.

**Fix options**:
1. Override each column filter's `doesFilterPass` to always return `true` when `serverSideFiltering` is enabled
2. Use `suppressFilterApply` (if available in v35) at column level
3. Set `filter: false` on `defaultColDef` when `serverSideFiltering` is true, but use custom floating filter inputs that collect values without applying them

**Recommended fix**: Option 1 — pass `doesFilterPass: () => true` via `filterParams` on each column when `serverSideFiltering` is true. This keeps the filter UI active but prevents row hiding.

---

## FR-6: Enterprise Module Registration ✅ Complete

| Criterion | Status |
|-----------|--------|
| ColumnsToolPanelModule registered | ✅ |
| ColumnMenuModule registered | ✅ |
| SideBarModule registered | ✅ |
| Only needed modules registered | ✅ |
| No runtime errors | ✅ |

---

## FR-7: Native Floating Filter ✅ Complete

| Criterion | Status |
|-----------|--------|
| TextFloatingFilter.tsx removed | ✅ |
| AG Grid native filter used | ✅ |
| filterPlaceholder passed through | ✅ |
| filterDebounceMs passed through | ✅ |
| Default "Search…" placeholder | ✅ |
| Tests pass | ✅ |

---

## NFR Gaps

| NFR | Status | Gap |
|-----|--------|-----|
| NFR-1 Bundle Size | ✅ | Only 3 enterprise modules registered |
| NFR-2 Backward Compat | ✅ | All new props optional, no breaks |
| NFR-3 License Watermark | ⚠️ Doc | Text says "via setAgGridLicenseKey()" — stale; should say "via VITE_AG_GRID_LICENSE_KEY env var" |
| NFR-4 Storybook Docs | ✅ | 7 new stories created |
| NFR-5 Design-System Compliance | ❌ | No custom AG Grid theming applied to Column Tool Panel or Column Menu enterprise UI |

---

## Summary of Gaps

| # | Severity | Gap | Fix Effort |
|---|----------|-----|------------|
| 1 | 🔴 High | FR-5: Server-side filtering doesn't actually suppress client-side filtering | ~30 min code fix |
| 2 | 🟡 Medium | NFR-5: Enterprise UI not themed with design-system tokens | ~1 hour (AG Grid theme API) |
| 3 | 🟢 Low | FR-3: `allowDragFromColumnsToolPanel` not wired to toolPanelParams | 5 min fix |
| 4 | 🟢 Low | FR-1 + NFR-3: Stale requirement text (community "removed", setAgGridLicenseKey reference) | Doc-only fix |
