---
steering-version: 1.0.0
inclusion: fileMatch
fileMatchPattern: "*.tsx,*.ts,*.jsx"
---

# UI Patterns — Leveraged Platform (LP)

## Architecture: Micro-Frontend Shell (Module Federation)

All frontend code follows a Webpack Module Federation architecture:

- `lp.shell` — Host app; orchestrates and loads remote micro-frontends
- `lp.common` — Shared component library consumed by ALL micro-frontends
- Each bounded context (Auth, UserManagement, etc.) ships its own remote UI module

### Module Federation Rules
- The shell owns routing and layout chrome (nav, sidebar, header)
- Remotes must not import from each other directly — use `lp.common` for shared code
- All shared state flows through Redux; each remote has its own Redux slice
- Shared dependencies (React, Redux) are declared as singletons in the federation config

## Technology Stack

| Concern | Library/Tool |
|---------|-------------|
| Framework | React (functional components + hooks only) |
| State management | Redux (Redux Toolkit slices) |
| UI component library | lp-ui-components (lp_common) |
| Styling | CSS Modules + PostCSS + Autoprefixer |
| CSS compatibility target | `last 4 browsers` |
| Module bundler | Webpack 5 (Module Federation) |

## Component Library (`lp_common/src/controls/`)

All UI components must come from `lp_common` before introducing new third-party components. Available controls:

`autocomplete` · `breadcrumb` · `button` · `collapse` · `contextMenu` · `helpers` · `images` · `input` · `modal` · `select` · `steps` · `successpage` · `switch` · `table` · `tabs` · `tag` · `tree`

### Component Rules
- Use functional components with hooks — no class components
- Props must be typed (TypeScript interfaces or PropTypes)
- Each control lives in its own folder under `controls/`
- Styles are co-located (`styles.css` per component or central `controls/styles.css`)

## CSS / Styling Conventions

### Naming
- BEM-style class names for custom components: `block__element--modifier`
- lp-ui-components component overrides prefixed with `.lp-` scoped to the smallest reasonable parent

### Legacy Bootstrap Coexistence
When Bootstrap dialogs are present alongside LP modals, apply z-index overrides:
```css
.bootstrap-dialog ~ div .lp-modal-wrap,
.bootstrap-dialog ~ div .lp-modal-mask { z-index: 1060; }
.bootstrap-dialog ~ div .lp-select-dropdown { z-index: 1070; }
```

## API Response Envelope (Frontend Contract)

Every backend API call returns a uniform envelope — frontend code must handle all three shapes:

```typescript
// Success
{ serviceCallSucceeded: true, response: T }

// Validation failure
{ serviceCallSucceeded: false, validationErrors: ValidationError[] }

// Error
{ serviceCallSucceeded: false, error: ErrorObject }
```

### Handling Pattern
```typescript
const result = await apiCall();
if (result.serviceCallSucceeded) {
  // use result.response
} else if (result.validationErrors?.length) {
  // display field-level errors
} else {
  // display generic error from result.error
}
```

## Token Refresh
- JWT tokens are refreshed automatically via the `x-refresh-token` response header
- The shared `BaseService` intercepts all API responses and handles token refresh transparently
- Frontend components do not manage token refresh logic directly

## File & Folder Structure (per micro-frontend)

```
LP.<Name>.UI/
  src/
    components/       ← feature components (consume lp_common controls)
    pages/            ← route-level page components
    store/            ← Redux slices
    services/         ← API call wrappers (return the envelope shape above)
    types/            ← TypeScript interfaces
  webpack.config.js   ← Module Federation remote config
  package.json
```

## Table Sorting

When columns use nested `dataIndex` (e.g., `['glCode', 'display']`):
- `sorter.field` returns the ARRAY — backend can't match this
- `sorter.columnKey` returns the STRING key — use this for the `sortBy` API parameter

```tsx
const handleTableChange = (pagination, _filters, sorter) => {
  if (sorter && sorter.columnKey) {  // NOT sorter.field
    setSortBy(sorter.columnKey);
    setSortDir(sorter.order === 'ascend' ? 'asc' : 'desc');
  }
};
```

## Modal Pattern

- Use `Modal` component with `footer={null}` for custom footer buttons
- Reference data loaded once at the parent page level, passed as props to modals — don't reload on every modal open
- Form state: individual `useState` per field (controlled inputs)
- Validation: collect all errors, set `fieldErrors` state, display inline per field
- On save success: close modal, increment `refreshKey` to trigger list re-fetch

## Axios Instance (`useAxiosInstance()`)

The shared hook:
- Sets `baseURL` from `process.env.BASE_URL`
- Auto-attaches JWT from `authState.token`
- Response interceptor unwraps `response.data` — your `.then()` receives the data directly
- Request interceptor cancels previous requests to the same URL — be aware of this for concurrent calls
- Error interceptor shows `ErrorToast` for most errors — your code only needs to handle specific cases (400 field errors, 409 conflict refresh, 422 business rule)

## Do / Don't

| Do | Don't |
|----|-------|
| Use `lp_common` controls | Create one-off duplicate components |
| Handle all 3 API envelope shapes | Assume `serviceCallSucceeded` is always true |
| Co-locate styles with components | Use global CSS for component-specific styles |
| Use Redux Toolkit slices | Use local component state for shared app state |
| Declare shared deps as singletons in federation | Bundle React separately in each remote |
