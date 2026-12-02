# Design-System Alignment Requirements

> Comprehensive audit comparing all lp-ui-components implementations against their corresponding design-system YAML specs. This document captures gaps in visual structure, colour usage, token compliance, and interaction contracts.

## FR-1: Toast Visual Restructure — Inverted Header

**Spec**: `toast-notification.yaml`  
**Gap**: The spec mandates a "dark inverted header containing semantic icon, message title, and optional dismiss icon button" using `color.interaction.primaryHover` (#032843) background with inverse text/icon colour. The current implementation uses a flat white surface with a coloured semantic border on the left — no inverted header band.

**Required Changes**:
1. Add a dark header band (`background: #032843`) containing the semantic icon, title text, and dismiss button in `--lp-color-text-inverse` (#fff).
2. Body (optional supporting copy) renders below the header on a white surface with `--lp-color-text` default colour.
3. Semantic border (1px, tone-specific: info=#005390, success=#23890b, warning=#f79352, danger=#b81800) wraps the full toast container.
4. Keep existing auto-dismiss, pause-on-hover/focus, and tone semantics unchanged.

---

## FR-2: Toast Info Border Colour Correction

**Spec**: `toast-notification.yaml` → tokens.required → `color.brand.primary`  
**Gap**: The info toast uses `#005390` for its border — this is correct per spec. No change needed here. ✅

---

## FR-3: Breadcrumb Home Icon Migration

**Spec**: `breadcrumb.yaml` → anatomy: "Home item rendered as a Font Awesome solid home icon"  
**Gap**: Current implementation uses the text character `⌂` (Unicode house) instead of `<Icon name="house" />`. The spec explicitly requires a Font Awesome Sharp Solid home glyph.

**Required Changes**:
1. Replace `⌂` character with `<Icon name="house" size="sm" decorative />` for the home icon link.
2. Replace `⌂` character with `<Icon name="house" size="sm" decorative />` for the current-page home case.
3. Retain `aria-label="Home"` on the link and `aria-hidden` on the icon glyph.

---

## FR-4: TextareaField Token Migration

**Spec**: `textarea-field.yaml` + `foundations/form-controls.md`  
**Gap**: TextareaField uses hardcoded hex values (`#9fa6bc`, `#3e465b`, `#005390`, `#f3f8fc`, `#b81800`, `#fabcb3`, `#f5f7fa`, `#8a94ad`, `#8e1300`, `#525b75`) instead of `var(--lp-*, fallback)` CSS custom properties. Every other form control (InputField, SingleSelect, MultiSelect, DateRangePicker) correctly uses tokens. This breaks the theming contract — consumers who override `:root` tokens cannot restyle TextareaField.

**Required Changes**:
1. Replace all hardcoded hex values with the appropriate `var(--lp-*, fallback)` references matching the pattern used in InputField.
2. Full mapping:
   - `#9fa6bc` → `var(--lp-color-border-input, #9fa6bc)`
   - `#3e465b` → `var(--lp-color-control-off, #3e465b)`
   - `#005390` → `var(--lp-color-primary, #005390)`
   - `#f3f8fc` → `var(--lp-color-hover, #f3f8fc)`
   - `#ffffff` → `var(--lp-color-surface, #ffffff)`
   - `#b81800` → `var(--lp-color-input-error, #b81800)`
   - `#fabcb3` → `var(--lp-color-input-error-ring, #fabcb3)`
   - `#f5f7fa` → `var(--lp-color-input-disabled-bg, #f5f7fa)`
   - `#8a94ad` → `var(--lp-color-input-disabled-text, #8a94ad)`
   - `#8e1300` → `var(--lp-color-input-error-text, #8e1300)`
   - `#525b75` → `var(--lp-color-text-muted, #525b75)`
   - Font family → `var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif)`
   - Radius → `var(--lp-radius, 6px)`

---

## FR-5: SingleSelect Check Icon Standardisation

**Spec**: `single-select.yaml` → style: "Use a check indicator at the right edge for the selected option"  
**Gap**: The selected-option check indicator uses a raw `✓` text character instead of the `<Icon name="check" />` component. All other components (CheckboxField, MultiSelect, FileUpload) use the Icon primitive for check marks.

**Required Changes**:
1. Replace `'✓'` string with `<Icon name="check" size="sm" />` in the option check indicator.
2. Ensure `aria-hidden="true"` remains on the check container.

---

## FR-6: Tag Leading Icon Support

**Spec**: `status-badge.yaml` → anatomy: "Optional leading icon"  
**Gap**: The Tag component has no `icon` prop. The design-system spec includes an optional leading icon in the badge anatomy. Other design-system consumers (AlertInlineMessage, Toast) use icons alongside status labels — Tag should support this pattern.

**Required Changes**:
1. Add optional `icon?: React.ReactNode` prop to TagProps.
2. Render the icon before the label text with `aria-hidden="true"` (decorative — label provides meaning).
3. Add `gap: 4px` between icon and text when icon is present.

---

## FR-7: Toast Danger Border Colour Alignment

**Spec**: `toast-notification.yaml` → tokens → `color.status.danger` = `#b42318`  
**Gap**: The toast danger variant uses `#b81800` (input error token) instead of `#b42318` (status danger token). Per the design-system intent file, `color.status.danger` (#b42318) is for "critical state color for budget overages and destructive/errors" while `color.input.error` (#b81800) is specifically for "error border and title color for general input fields."

**Required Changes**:
1. Change `.lp-toast--danger` border and accent from `#b81800` to `var(--lp-color-danger, #b42318)`.

---

## NFR-1: Visual Regression — No Other Components Affected

All changes must be isolated to the target components. No modifications to any component that is currently passing visual review.

## NFR-2: Theming Contract Compliance

After FR-4, every component in the library must use `var(--lp-*, fallback)` for all visual tokens (colour, font-family, radius). No hardcoded hex values in component CSS except as the fallback value inside a `var()` declaration.

## NFR-3: Web Component Parity

All changes apply equally to React and Web Component (Shadow DOM) rendering paths. The `<style>` block pattern continues to work inside Shadow DOM because CSS custom properties inherit through shadow boundaries.

## NFR-4: Build & Type Safety

`npx tsc --noEmit` passes with zero errors. `npx vitest --run` passes with zero failures. `npx vite build` succeeds.
