# Smart DatePicker Execution Plan

## Approach

- **Depth**: Standard (clear spec, component-library scope)
- **Skipped stages**: User Stories (library), Application Design (no services), NFR Design, Infrastructure
- **Active stages**: Requirements → Workflow Planning → Units Generation → Code Generation → Build & Test

## Unit Decomposition

### Unit 1: Date Parsing Engine (Foundation)
**FR**: FR-1, FR-2  
**Scope**: Pure utility module — no React, no DOM  
**Deliverables**:
- `src/components/DatePicker/dateUtils.ts` — parser, formatter, validator, shortcuts
- `src/components/DatePicker/dateUtils.test.ts` — comprehensive tests for all formats

### Unit 2: Smart Input Field (DatePicker atom)
**FR**: FR-1, FR-3, FR-6, FR-7  
**Depends on**: Unit 1  
**Scope**: Single-date smart text input + calendar icon button (no calendar overlay yet)  
**Deliverables**:
- `src/components/DatePicker/DatePicker.tsx` — smart input component
- `src/components/DatePicker/types.ts`
- `src/components/DatePicker/DatePicker.stories.tsx`
- `src/components/DatePicker/DatePicker.test.tsx`

### Unit 3: Calendar Overlay
**FR**: FR-4, FR-6  
**Depends on**: Unit 1  
**Scope**: Calendar dialog with grid, month/year navigation, keyboard  
**Deliverables**:
- `src/components/DatePicker/Calendar.tsx` — calendar overlay sub-component
- `src/components/DatePicker/Calendar.test.tsx`
- Integration into DatePicker via prop/state wiring

### Unit 4: DateRangePicker Rebuild
**FR**: FR-5, FR-6, FR-7  
**Depends on**: Unit 2, Unit 3  
**Scope**: Two smart inputs + two-month calendar + range highlighting  
**Deliverables**:
- Rebuild `src/components/DateRangePicker/DateRangePicker.tsx`
- Update `src/components/DateRangePicker/types.ts`
- Update stories
- Backward-compatible prop changes (additive only)

## Estimated Effort

| Unit | Complexity | Estimate |
|------|-----------|----------|
| Unit 1 | Medium (parsing logic, edge cases) | ~45 min |
| Unit 2 | Medium (input states, commit model) | ~45 min |
| Unit 3 | High (calendar grid, keyboard, positioning) | ~90 min |
| Unit 4 | Medium (composition, range logic) | ~60 min |

**Total**: ~4 hours

## Risk

- Calendar positioning inside scroll containers / Shadow DOM — mitigate with portal option
- Date parsing ambiguity (is `1226` → 12/26/current-year or 01/02/2026?) — follow spec: progressive MM/DD/YYYY
- Browser inconsistencies with `inputmode="numeric"` — test across Chrome, Firefox, Safari
