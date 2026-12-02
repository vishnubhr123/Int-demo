# Smart DatePicker Requirements

> Replace native `<input type="date">` with the design-system's input-first + calendar-assisted model.

## Source

- `design-system/components/molecules/date-range-picker.yaml`
- `design-system/foundations/form-controls.md`
- `design-system/docs/markup-contracts.md`

## Functional Requirements

### FR-1: Smart Text Input (Single Date)

Create a `DatePicker` atom that accepts typed dates in a continuous text field.

**Acceptance Criteria:**
- Renders `<input type="text" inputmode="numeric">` with placeholder `__/__/____`
- Accepts multiple date formats: `62026`, `6202026`, `06202026`, `2026-06-20`, `6/20/26`, `6-2-26`, `6.2.26`, `June 2 2026`
- Normalizes display to `MM/DD/YYYY` on blur/commit
- Stores canonical value as ISO `YYYY-MM-DD`
- Validates on blur or Enter, not on every keystroke
- Invalid dates show specific error text (e.g., "February has 28 days in 2026")
- Does not auto-correct invalid dates into nearby real dates
- Preserves incomplete drafts until blur/commit

### FR-2: Typed Shortcuts

**Acceptance Criteria:**
- `t` → today
- `y` → yesterday
- `tm` → tomorrow
- `+N` → today + N days (e.g., `+7`)
- `-N` → today - N days (e.g., `-30`)
- `m` → first day of current month
- `me` → last day of current month
- `q` → first day of current quarter

### FR-3: Calendar Icon Button

**Acceptance Criteria:**
- Trailing calendar icon button (Font Awesome `calendar` or `calendar-days`) inside the field wrapper
- Click or `Alt+Down` opens the calendar overlay
- Calendar is optional assistance — never required to enter a date
- Icon button has `aria-haspopup="dialog"`, `aria-expanded`, and `aria-controls`

### FR-4: Calendar Overlay (Single Date)

**Acceptance Criteria:**
- Dialog overlay with month/year navigation (dropdown selectors, not month-by-month stepping)
- Weekday headers + date grid
- Today visually distinct; selected date stronger than today
- Disabled dates visible but not selectable
- Arrow keys navigate the grid; Enter selects; Escape closes and restores focus
- Selecting a date commits and closes
- Clear action available

### FR-5: Date Range Picker (Smart Input)

Rebuild `DateRangePicker` using the smart-input foundation from FR-1.

**Acceptance Criteria:**
- Two visible "Start Date" and "End Date" smart text fields
- Cross-bounding: start constrains end, end constrains start
- Two-month calendar when open
- Calendar selections commit directly (no Apply button)
- Range highlighting between endpoints
- All typed shortcuts and parsing from FR-1 & FR-2 apply to both fields

### FR-6: Keyboard & Commit Model

**Acceptance Criteria:**
- Enter: commits typed date, closes calendar, blurs input
- Tab: commits and allows native focus movement
- Escape: restores pre-focus value, closes calendar, does NOT emit commit
- `Down Arrow` / `Alt+Down`: opens calendar from input or calendar button
- Calendar grid: Arrow keys (day), Page Up/Down (month), Shift+Page Up/Down (year), Home/End (week)

### FR-7: Form Integration

**Acceptance Criteria:**
- Single date: `name` prop renders a hidden `<input>` with canonical ISO value
- Range: `startName` and `endName` render hidden canonical form inputs
- Exposed `value` is `YYYY-MM-DD` string or `null`
- Never exposes Date objects, dayjs, Moment, or Temporal through props

## Non-Functional Requirements

### NFR-1: No External Date Library

Build date parsing and formatting without dayjs, date-fns, Moment, or Temporal. Keep the bundle lean. Use native `Date` internally only for validation; public API is ISO strings.

### NFR-2: Design-System Token Compliance

All colours, fonts, radii, focus rings, and sizing use `var(--lp-*, fallback)` CSS custom properties from `tokens.css`.

### NFR-3: Shadow DOM Parity

Works in both light DOM and Web Component Shadow DOM via inline `<style>` pattern.

### NFR-4: Accessibility (WCAG 2.1 AA)

- Visible labels programmatically associated
- `aria-invalid`, `aria-describedby` for errors
- Calendar uses `role="dialog"` with grid/gridcell semantics
- Focus trap inside calendar dialog
- All date cells announce full date + state

### NFR-5: Mobile Touch Target

Interactive targets are at least 44px where touch is expected.

## Out of Scope

- Full-screen mobile date surface (future)
- Time-of-day / timezone selection
- Recurrence / booking patterns
- Fiscal period presets (consumer responsibility)
