# @procurementpartners/lp-ui-components

Reusable React components and Web Components for the Leveraged Platform UI, aligned with the Convergence design system.

## Installation

This package is published to [GitHub Packages](https://github.com/orgs/Procurementpartners/packages). You need a GitHub Personal Access Token (PAT) to install it.

### 1. Create a GitHub Personal Access Token

1. Go to **GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic)**
   Direct link: https://github.com/settings/tokens/new
2. Click **Generate new token (classic)** — make sure you're on the **classic** page, not fine-grained.
3. Fill in:
   - **Note:** `lp-ui-components access` (or any description)
   - **Expiration:** choose what suits your needs
   - **Scopes — select these checkboxes:**
     - `read:packages` — required to install the package
     - `repo` — required because the repository is private
   - If you also need to **publish** new versions, select `write:packages` instead (it includes `read:packages`)
4. Click **Generate token** and copy it immediately.

### 2. Configure `.npmrc` in the consuming project

Create a `.npmrc` file at the root of your host application:

```properties
@procurementpartners:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=YOUR_TOKEN_HERE
```

For CI environments, use an environment variable instead of hardcoding the token:

```properties
@procurementpartners:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}
```

### 3. Install

```bash
npm install @procurementpartners/lp-ui-components
```

### Token permission summary

| Action | Required scopes |
|--------|----------------|
| Install (read-only) | `read:packages` + `repo` |
| Publish new versions | `write:packages` + `repo` |
| Unpublish / delete | `delete:packages` + `repo` |

---

## Components

### Atoms (single-purpose primitives)

| Component | React | Web Component | Description |
|-----------|:-----:|:-------------:|-------------|
| Button | ✅ | `<lp-button>` | Command button with variants (primary, secondary, text, danger, link-button) |
| CheckboxField | ✅ | `<lp-checkbox-field>` | Single checkbox with label and validation states |
| Icon | ✅ | `<lp-icon>` | Font Awesome 7 Classic icon renderer (solid default, plus regular, light, thin) |
| InputField | ✅ | `<lp-input-field>` | Text/numeric input with validation states, prefix/suffix |
| RadioField | ✅ | `<lp-radio-field>` | Single radio button with label |
| SingleSelect | ✅ | `<lp-single-select>` | Dropdown select with search |
| SwitchField | ✅ | `<lp-switch-field>` | Toggle switch for settings |
| Tag | ✅ | `<lp-tag>` | Colored pill/badge for statuses and labels |
| TextareaField | ✅ | `<lp-textarea-field>` | Multi-line text input with character count |

### Molecules (composed from atoms, complex internal state)

| Component | React | Web Component | Description |
|-----------|:-----:|:-------------:|-------------|
| AlertInlineMessage | ✅ | — | Contextual inline alert (info, success, warning, danger) |
| Breadcrumb | ✅ | `<lp-breadcrumb>` | Navigation breadcrumb trail |
| CheckboxGroup | ✅ | — | Grouped checkboxes with Select All |
| CheckboxTree | ✅ | `<lp-checkbox-tree>` | Hierarchical multi-select tree with cascade |
| DataGrid | ✅ | `<lp-data-grid>` | AG Grid Enterprise wrapper with design-system theming |
| DateRangePicker | ✅ | — | Compound From/To date input with cross-bounding |
| Drawer | ✅ | `<lp-drawer>` | Side-attached panel/resizable overlay |
| FileUpload | ✅ | `<lp-file-upload>` | Drag-and-drop file upload with validation and progress |
| Modal | ✅ | `<lp-modal>` | Dialog overlay (decision, functional, destructive) |
| MultiSelect | ✅ | — | Searchable multi-value select with checkboxes |
| RadioGroup | ✅ | — | Grouped radio buttons |
| Tabs | ✅ | `<lp-tabs>` | Page-level section switcher |
| Toast | ✅ | — | Transient notification with auto-dismiss and stacking |
| Tooltip | ✅ | `<lp-tooltip>` | Hover/focus explanatory text with collision-aware positioning |

---

## Icon Font Setup (Required)

This library uses **Font Awesome 7 Classic** icons at the design-system weight (**Solid, 900**) internally (for checkboxes, selects, alerts, toasts, toolbar buttons, and close/dismiss controls). The `@fortawesome/fontawesome-pro` package ships as a dependency, so the woff2 font files are available in your `node_modules` after install.

**You must declare the `@font-face` rules in your app's global CSS** before any components render. The family name must be `"Font Awesome 7 Pro"` (Font Awesome's Classic family); Sharp fonts are no longer used. Without this, icon glyphs will be invisible (components still function — just no visible icon).

### Webpack (LP host apps)

Add to your global CSS file (e.g., `src/styles/global.css` or `index.css`):

```css
@font-face {
  font-family: "Font Awesome 7 Pro";
  src: url("~@fortawesome/fontawesome-pro/webfonts/fa-solid-900.woff2") format("woff2");
  font-weight: 900;
  font-style: normal;
  font-display: block;
}

/* Optional: additional weights for regular/light/thin variants */
@font-face {
  font-family: "Font Awesome 7 Pro";
  src: url("~@fortawesome/fontawesome-pro/webfonts/fa-regular-400.woff2") format("woff2");
  font-weight: 400;
  font-style: normal;
  font-display: block;
}
```

> The `~` prefix tells Webpack to resolve from `node_modules`.

### Vite

```css
@font-face {
  font-family: "Font Awesome 7 Pro";
  src: url("/node_modules/@fortawesome/fontawesome-pro/webfonts/fa-solid-900.woff2") format("woff2");
  font-weight: 900;
  font-style: normal;
  font-display: block;
}
```

### Copy to public folder (any bundler)

```bash
cp node_modules/@fortawesome/fontawesome-pro/webfonts/fa-solid-900.woff2 public/fonts/
cp node_modules/@fortawesome/fontawesome-pro/webfonts/fa-regular-400.woff2 public/fonts/
```

```css
@font-face {
  font-family: "Font Awesome 7 Pro";
  src: url("/fonts/fa-solid-900.woff2") format("woff2");
  font-weight: 900;
  font-style: normal;
  font-display: block;
}
```

---

## Getting Started

### React components — named imports

```tsx
import { Button, DataGrid, Tag, Toast } from '@procurementpartners/lp-ui-components';

// Tree-shakeable per-component imports
import { Button } from '@procurementpartners/lp-ui-components/Button';
import { DataGrid } from '@procurementpartners/lp-ui-components/DataGrid';
import { Tag } from '@procurementpartners/lp-ui-components/Tag';
import { MultiSelect } from '@procurementpartners/lp-ui-components/MultiSelect';
import { Drawer } from '@procurementpartners/lp-ui-components/Drawer';
```

### Web Components (bundler) — side-effect import auto-registers

```ts
import '@procurementpartners/lp-ui-components/button';
// <lp-button> is now available

import '@procurementpartners/lp-ui-components/data-grid';
// <lp-data-grid> is now available
```

```html
<lp-button variant="primary">Save Changes</lp-button>
<lp-data-grid></lp-data-grid>
```

### Web Components (plain HTML) — single script, all components

```html
<script src="node_modules/@procurementpartners/lp-ui-components/dist/lp-ui-common.global.js"></script>
<lp-button variant="primary">Save</lp-button>
<lp-data-grid></lp-data-grid>
```

### Available sub-path imports

| Import path | Registers | Element |
|-------------|-----------|---------|
| `.../breadcrumb` | `<lp-breadcrumb>` | Breadcrumb |
| `.../button` | `<lp-button>` | Button |
| `.../checkbox-field` | `<lp-checkbox-field>` | CheckboxField |
| `.../checkbox-tree` | `<lp-checkbox-tree>` | CheckboxTree |
| `.../data-grid` | `<lp-data-grid>` | DataGrid |
| `.../drawer` | `<lp-drawer>` | Drawer |
| `.../file-upload` | `<lp-file-upload>` | FileUpload |
| `.../icon` | `<lp-icon>` | Icon |
| `.../input-field` | `<lp-input-field>` | InputField |
| `.../modal` | `<lp-modal>` | Modal |
| `.../radio-field` | `<lp-radio-field>` | RadioField |
| `.../single-select` | `<lp-single-select>` | SingleSelect |
| `.../switch-field` | `<lp-switch-field>` | SwitchField |
| `.../tabs` | `<lp-tabs>` | Tabs |
| `.../tag` | `<lp-tag>` | Tag |
| `.../textarea-field` | `<lp-textarea-field>` | TextareaField |
| `.../tooltip` | `<lp-tooltip>` | Tooltip |

---

## Usage Examples

### Button

```tsx
import { Button } from '@procurementpartners/lp-ui-components';

<Button variant="primary" onClick={handleSave}>Save Changes</Button>
<Button variant="secondary" onClick={handleCancel}>Cancel</Button>
<Button variant="danger" onClick={handleDelete}>Delete</Button>
<Button variant="link-button" href="/records">Back to list</Button>
<Button variant="primary" size="sm">Compact</Button>
<Button variant="ghost" iconOnly icon="fa-solid fa-download" ariaLabel="Export" />
<Button variant="primary" icon="fa-solid fa-plus">Add</Button>
```

#### `<lp-button>` web component

Plain HTML attributes map 1:1 to the React props. The label comes from `textContent`.

```html
<!-- icon-only ghost button -->
<lp-button variant="ghost" icon-only icon="fa-solid fa-download" aria-label="Export"></lp-button>
<!-- icon + text -->
<lp-button variant="primary" icon="fa-solid fa-plus">Add</lp-button>
```

| Attribute | Maps to | Notes |
|-----------|---------|-------|
| `variant` | `variant` | default `primary` |
| `type` | `type` | default `button` |
| `disabled` / `loading` | `disabled` / `loading` | true when value is `''` or `'true'` |
| `aria-label` | `ariaLabel` | accessible name |
| `class-name` | `className` | extra CSS class |
| `href` / `target` / `rel` | — | link-button variant |
| `icon` | `icon` | Font Awesome class string (e.g. `fa-solid fa-plus`) |
| `icon-only` | `iconOnly` | true when value is `''` or `'true'` |
| `icon-position` | `iconPosition` | `leading` (default) or `trailing` |
| `size` | `size` | `sm` / `md` / `lg` |

For anything the attributes can't express (JS click handlers, dynamic values from a framework),
assign the **`config`** property — a `Partial<ButtonProps>` exported as `LPButtonConfig`. It
mirrors `<lp-data-grid>`'s `config`: assigning a new object replaces the previous one (no deep
merge) and re-renders. **Precedence:** `config` values override the matching attribute, which
overrides the React default. `config.children` (a string) overrides `textContent`. A
`button-click` CustomEvent still fires on every click, on top of any `config.onClick`.

```ts
// OnCare / Angular — configure via the JS `config` property.
// template: <lp-button #exportBtn id="facility-export-button"></lp-button>
exportBtnEl.config = {
  ariaLabel: 'Export facilities',
  variant: 'ghost',
  iconOnly: true,
  icon: 'fa-solid fa-download',
  disabled: totalResults === 0,
  onClick: () => exportCsv(),
};

// template: <lp-button #addBtn id="facility-add-button">Add</lp-button>
addBtnEl.config = {
  variant: 'primary',
  icon: 'fa-solid fa-plus',
  onClick: () => goToAddNew(),
};
```

Font Awesome CSS is injected into the button's shadow root automatically, but only when an icon
is set — icon-free buttons stay byte-identical to before. The host element's `id` stays on the
host; it is not copied into the shadow DOM (set `config.id` to put an id on the inner element).

### DataGrid

```tsx
import { DataGrid } from '@procurementpartners/lp-ui-components';
import type { LPColDef } from '@procurementpartners/lp-ui-components';

interface MyRow {
  id: number;
  name: string;
  status: string;
  amount: number;
}

const columns: LPColDef<MyRow>[] = [
  { field: 'id', headerName: 'ID', maxWidth: 70, columnFilterType: 'none' },
  { field: 'name', headerName: 'Name' },
  {
    field: 'status',
    headerName: 'Status',
    tagConfig: {
      colorMap: { Active: '#16a34a', Pending: '#ea580c', Draft: '#6b7280' },
      variant: 'outlined',
    },
  },
  { field: 'amount', headerName: 'Amount', columnFilterType: 'number' },
];

<DataGrid<MyRow>
  rowData={data}
  columnDefs={columns}
  density="standard"
  enableHeaderFilters={true}
  pagination={{
    enabled: true,
    mode: 'client',
    pageSize: 25,
  }}
  height={500}
/>
```

### DataGrid with Tree Filter

```tsx
import { DataGrid, flattenTreeData } from '@procurementpartners/lp-ui-components';
import type { LPColDef } from '@procurementpartners/lp-ui-components';

interface InventoryRow {
  id: number;
  item: string;
  location: string;
  quantity: number;
}

// API returns nested data for the filter tree
const locationTree = [
  { id: 1, name: 'Main Store', subInventories: [
    { id: 2, name: 'Shelf A', subInventories: [] },
    { id: 3, name: 'Shelf B', subInventories: [
      { id: 4, name: 'Bin 1', subInventories: [] },
    ]},
  ]},
];

// Convert nested API data to flat tree filter nodes
const locationNodes = flattenTreeData(locationTree, {
  childrenKey: 'subInventories',
  labelKey: 'name',
});

const columns: LPColDef<InventoryRow>[] = [
  { field: 'item', headerName: 'Item' },
  {
    field: 'location',
    headerName: 'Location',
    columnFilterType: 'tree',
    treeFilterConfig: { nodes: locationNodes },
  },
  { field: 'quantity', headerName: 'Qty', columnFilterType: 'number' },
];

<DataGrid<InventoryRow> rowData={data} columnDefs={columns} height={400} />
```

### Tag

```tsx
import { Tag } from '@procurementpartners/lp-ui-components';

<Tag label="Pending" color="#ea580c" variant="outlined" />
<Tag label="Active" color="#16a34a" variant="filled" />
<Tag label="John Doe" color="#7c3aed" variant="soft" />
```

### InputField

```tsx
import { InputField } from '@procurementpartners/lp-ui-components';

<InputField label="Email" placeholder="you@company.com" type="email" />
<InputField label="Amount" prefix="$" numeric placeholder="0.00" />
<InputField label="Name" errorText="Name is required" />
```

### TextareaField

```tsx
import { TextareaField } from '@procurementpartners/lp-ui-components';

<TextareaField label="Notes" placeholder="Enter details..." rows={5} />
<TextareaField label="Description" maxLength={500} value={text} onChange={setText} />
<TextareaField label="Comment" errorText="Required field" />
```

### SingleSelect

```tsx
import { SingleSelect } from '@procurementpartners/lp-ui-components';

<SingleSelect
  label="Country"
  placeholder="Select a country"
  options={[
    { value: 'us', label: 'United States' },
    { value: 'uk', label: 'United Kingdom' },
    { value: 'au', label: 'Australia' },
  ]}
  selectedValue={country}
  onSelect={(opt) => setCountry(opt.value)}
/>
```

### MultiSelect

```tsx
import { MultiSelect } from '@procurementpartners/lp-ui-components';

<MultiSelect
  label="Assign Users"
  placeholder="Select users..."
  options={[
    { value: '1', label: 'Alice' },
    { value: '2', label: 'Bob' },
    { value: '3', label: 'Charlie' },
  ]}
  selectedValues={selectedUsers}
  onOptionSelect={(opt) => toggle(opt.value)}
  onSelectAll={(visible, selected) => handleSelectAll(visible, selected)}
  onClearSelection={() => setSelectedUsers([])}
/>
```

### Modal

```tsx
import { Modal } from '@procurementpartners/lp-ui-components';

<Modal
  open={showModal}
  title="Confirm Delete"
  variant="destructive"
  onClose={() => setShowModal(false)}
  onConfirm={handleDelete}
  confirmLabel="Delete"
>
  <p>This action cannot be undone.</p>
</Modal>
```

### Drawer

```tsx
import { Drawer } from '@procurementpartners/lp-ui-components';

<Drawer
  open={showDrawer}
  title="Filter Settings"
  variant="panel"
  side="right"
  size="md"
  onClose={() => setShowDrawer(false)}
  primaryAction="Apply Filters"
  onPrimaryAction={applyFilters}
  secondaryAction="Clear"
  onSecondaryAction={clearFilters}
>
  {/* Filter form content */}
</Drawer>

{/* Resizable variant for document preview */}
<Drawer
  open={showPreview}
  title="Document Preview"
  variant="resizable"
  size="lg"
  onClose={() => setShowPreview(false)}
>
  {/* Document content */}
</Drawer>
```

### Toast

```tsx
import { ToastContainer, toast } from '@procurementpartners/lp-ui-components';

// Mount the container once in your app root
<ToastContainer position="top-right" />

// Fire toasts from anywhere
toast({ title: 'Record saved', tone: 'success' });
toast({ title: 'Upload failed', body: 'File exceeds 10MB limit', tone: 'danger' });
toast({ title: 'Processing...', tone: 'info', duration: 0 }); // manual dismiss
```

### Tooltip

```tsx
import { Tooltip } from '@procurementpartners/lp-ui-components';

<Tooltip content="Download as CSV" placement="bottom">
  <Button variant="text" iconOnly><Icon name="download" /></Button>
</Tooltip>
```

### CheckboxTree

```tsx
import { CheckboxTree } from '@procurementpartners/lp-ui-components';
import type { CheckboxTreeNode } from '@procurementpartners/lp-ui-components';

const nodes: CheckboxTreeNode[] = [
  {
    id: 'permissions',
    label: 'Permissions',
    expanded: true,
    children: [
      { id: 'read', label: 'Read', checked: true },
      { id: 'write', label: 'Write', checked: false },
      { id: 'delete', label: 'Delete', disabled: true, tooltip: 'Admin only' },
    ],
  },
];

<CheckboxTree
  label="Access Control"
  nodes={nodes}
  onToggleNode={(node, checked) => updatePermission(node.id, checked)}
/>
```

### DateRangePicker

```tsx
import { DateRangePicker } from '@procurementpartners/lp-ui-components';

<DateRangePicker
  label="Report Period"
  fromValue={startDate}
  toValue={endDate}
  onFromChange={setStartDate}
  onToChange={setEndDate}
  minDate="2020-01-01"
/>
```

### FileUpload

```tsx
import { FileUpload } from '@procurementpartners/lp-ui-components';

<FileUpload
  accept=".pdf,.csv"
  multiple
  maxFileSize={10 * 1024 * 1024}
  maxFiles={5}
  helperText="PDF or CSV, max 10MB each"
  onUpload={(files) => uploadToServer(files)}
  onValidationError={(errors) => showErrors(errors)}
/>
```

### Icon

```tsx
import { Icon } from '@procurementpartners/lp-ui-components';

// Decorative icon (hidden from screen readers)
<Icon name="search" />

// Semantic icon (announced by screen readers)
<Icon name="triangle-exclamation" decorative={false} label="Warning" />

// Sizes: sm (12px), md (16px), lg (20px), xl (24px)
<Icon name="download" size="lg" color="#005390" />

// Variants: solid (default), regular, light, thin
<Icon name="user" variant="regular" />
<Icon name="circle-info" variant="light" size="xl" />
```

The Icon component accepts any [Font Awesome](https://fontawesome.com/icons) icon name. Common names used internally: `check`, `minus`, `xmark`, `chevron-down`, `chevron-up`, `chevron-left`, `chevron-right`, `search`, `plus`, `arrows-rotate`, `download`, `upload`, `table-columns`, `filter`, `sort`, `pen-to-square`, `trash`, `copy`, `circle-info`, `circle-check`, `circle-exclamation`, `triangle-exclamation`, `user`, `power-off`, `eye`, `eye-slash`, `ellipsis-vertical`, `grip-dots-vertical`, `spinner`, `house`, `gear`, `calendar`, `clock`, `folder`, `file`, `envelope`, `bell`, `bookmark`, `star`, `heart`, `comment`, `share`, `link`, `lock`, `unlock`.

### Web Component (DataGrid)

```html
<script type="module">
  import '@procurementpartners/lp-ui-components/data-grid';
</script>

<lp-data-grid id="grid" height="500" density="standard"></lp-data-grid>

<script>
  document.getElementById('grid').config = {
    rowData: [...],
    columnDefs: [...],
    pagination: { enabled: true, pageSize: 25 },
  };
</script>
```

---

## DataGrid Features

- **AG Grid Enterprise** — Full enterprise feature set (column tool panel, set filter, row grouping, etc.)
- **Convergence design-system theming** — via AG Grid Theming API (`themeQuartz.withParams`)
- **Density tiers** — comfortable, standard, compact, ultra-compact
- **Floating filter row** — native AG Grid filters with per-column placeholders
- **Set filter** — inclusion-model dropdown filter with search
- **Tree filter** — hierarchical tree list filter for nested data (e.g., inventory locations, org charts)
- **Column Tool Panel + Column Menu** — show/hide, reorder, pin, resize columns
- **Pagination** — server-side (AG Grid Server-Side Row Model) or client-side
- **Pagination sync** — automatic block-size alignment ensures one page = one fetch; `onPageSizeChanged` / `onPageChanged` callbacks for persistence
- **Infinite scroll** — virtual scrolling with on-demand data loading
- **Horizontal scrubber** — design-system floating handle above the native horizontal scrollbar when columns overflow (drag, keyboard, `role="scrollbar"`); on by default, `horizontalScrubber={false}` turns it off
- **Row selection** — single or multiple with bulk action bar
- **Toolbar** — refresh, export, column manager, density picker, saved views
- **Tag cell renderer** — automatic status badge/pill rendering via `tagConfig`
- **Inline cell actions** — row-scoped action buttons
- **Grid states** — loading, empty, no-results, and error overlay states
- **Suppressed cell focus** — static cells don't receive focus per design-system doctrine
- **Custom renderers** — register your own cell renderers

---

## Data Loading

The grid signals what data it needs; the host app owns fetching.

### Static data (client-side)

```tsx
<DataGrid rowData={allRows} columnDefs={columns} />
```

### Pagination (server-side)

`mode` defaults to `'server'`, but server-side pagination only engages when you provide `onServerLoad`. When it does, the grid fetches one page at a time and tracks the current page itself — return the page rows plus the total count. If `onServerLoad` is omitted, the grid falls back to client-side pagination over `rowData`.

**One page = one fetch** (v0.2.0+): The grid automatically keeps `cacheBlockSize` aligned with the effective page size, so changing the page size never produces multiple smaller requests. This also means scrolling within a page never refetches rows already on screen.

```tsx
<DataGrid
  columnDefs={columns}
  pagination={{
    enabled: true,
    pageSize: 25,
    onServerLoad: async ({ startRow, endRow, page, pageSize, sortModel, filterModel }) => {
      const res = await fetchRows({ startRow, endRow, sortModel, filterModel });
      return { rows: res.items, totalRows: res.totalCount };
    },
  }}
  onPageSizeChanged={(newSize) => savePreference('pageSize', newSize)}
  onPageChanged={(page) => savePreference('page', page)}
/>
```

#### Pagination callbacks (v0.2.0+)

| Prop | Fires when | Notes |
|------|-----------|-------|
| `onPageSizeChanged` | User changes the page size | Never fires for initial or restored values. Wire to persistence. |
| `onPageChanged` | User navigates to a different page | 0-based index. Never fires for initial or restored page. |

Both callbacks de-duplicate against the grid's initial/restored state, so they never echo your own restore back at you — safe to wire directly to a persistence layer without loop guards.

#### Pagination footer (v0.3.0+)

A paginated grid (`gridOptions.pagination: true`) keeps AG Grid's native footer, styled to match the design-system footer: a white band with a top divider, `Showing 1 – 50 of 122` on the left, and `Rows per page:`, the size selector, the page buttons and a `1 / 3` indicator on the right, with 8px corners. The rows-per-page list uses 40px rows; the highlighted size (the current one when the list opens, then the pointer or arrow keys) is bold primary blue. The list opens above a footer at the bottom of the viewport, and the controls wrap on narrow grids. With zero rows the indicator reads `0 / 0`. Mirrored with `gridOptions.enableRtl`.

The pager corner radius and focus shadow are overridable on any ancestor: `--lp-datagrid-pagination-radius` (default `8px`) and `--lp-datagrid-pagination-focus-shadow` (default `0 0 0 3px` primary at 50%).

Defaults apply only where you set nothing: `paginationPanels` → `['rowSummary', 'pageSize', 'pageSummary']`, and `localeText` keys `pageSizeSelectorLabel` (`Rows per page:`), `ariaPageSizeSelectorLabel` (`Rows per page`) and `to` (`–`). Your own `paginationPanels`, `localeText` keys, `getLocaleText` (which then owns all copy) and `suppressPaginationPanel` always win. Page size, page-size choices and whether a grid is paginated are unchanged.

The range prefix and page divider are drawn by the grid, so translate them with `paginationLabels` alongside `localeText`:

```tsx
<DataGrid
  rowData={rows}
  columnDefs={columns}
  paginationLabels={{ rangePrefix: 'Mostrando', pageDivider: 'de' }}
  gridOptions={{
    pagination: true,
    localeText: { to: 'a', of: 'de', page: 'Página', pageSizeSelectorLabel: 'Filas por página:', ariaPageSizeSelectorLabel: 'Filas por página' },
  }}
/>
```

The current page is AG Grid's page-jump input; for a read-only indicator pass `paginationPanels: ['rowSummary', 'pageSize', { type: 'pageSummary', suppressPageInput: true }]`. With a custom `popupParent` such as `document.body`, the rows-per-page list renders outside the grid and picks up `--lp-*` tokens defined at `:root`, not tokens overridden on a grid's container. In `<lp-data-grid>`, pass `paginationLabels` through `config`.

#### Horizontal scrolling (v0.2.18+)

When the columns are wider than the grid, the design-system scrubber floats 2px above AG Grid's native horizontal scrollbar: a 76×20px white pill (1px input border, 8px radius, soft shadow) inside a 76×40px drag target, with three grip bars and left/right chevrons that dim at the start and end. It is centered over the position the native scrollbar's thumb would have and moves as the grid scrolls. It shows only while the columns overflow; the native scrollbar is unchanged.

- **Drag** anywhere on the pill to scroll relative to where you pressed. A press without movement never scrolls.
- **Keyboard** (Tab to focus it): ←/→ scroll 40px, Page Up/Page Down scroll 80% of the visible width (at least 40px), Home/End jump to the start/end.
- **Screen readers**: `role="scrollbar"` named "Scroll grid horizontally", with `aria-valuemin`, `aria-valuemax`, `aria-valuenow`, `aria-valuetext` ("42% horizontally scrolled") and `aria-controls` pointing at the grid.
- **Safe area**: while it shows, the grid reserves 56px at the end of the list so the last row scrolls clear of it. It also sits above pinned-bottom rows, the pagination footer and the selection status bar.
- **Popups**: column menus, filter popups, the rows-per-page list and AG Grid's other popups stay above it, narrow grids included. It hides while the Row Size panel is open. Every grid on a page is independent.

It is on by default. Turn it off, or translate its text with a `DataGridHorizontalScrubberConfig`:

```tsx
<DataGrid rowData={rows} columnDefs={columns} horizontalScrubber={false} />

<DataGrid
  rowData={rows}
  columnDefs={columns}
  horizontalScrubber={{
    ariaLabel: 'Desplazar la tabla horizontalmente',
    ariaValueText: (percent) => `${percent} % desplazado`,
  }}
/>
```

`false` removes the scrubber, the safe area and the `data-horizontal-overflow` attribute. In `<lp-data-grid>`, use the `horizontal-scrubber="false"` attribute (before or after the element connects), the `horizontalScrubber` property, or `config.horizontalScrubber`.

Overridable on the grid or any ancestor: `--lp-datagrid-scrubber-pinned-bottom-offset` (replaces the measured pinned-bottom clearance), `--lp-datagrid-scrubber-row-clearance` (`56px`), `--lp-datagrid-scrubber-radius` (`8px`), `--lp-datagrid-scrubber-shadow` (`0 4px 12px rgba(49, 55, 74, 0.22)`) and `--lp-datagrid-scrubber-gap` (`2px`).

The grid container contains horizontal overflow (`min-width: 0; max-width: 100%; overflow-x: clip`) and is a positioned, isolated stacking context (`position: relative; isolation: isolate`), so wide columns never scroll the page sideways and the scrubber never paints over page chrome. A `width` wider than the parent is capped at the parent's width. These rules have zero specificity, so a `className` rule overrides them, and they apply with `horizontalScrubber={false}` too. The scrubber is not shown with `gridOptions.enableRtl`; the native scrollbar remains.

### Infinite scroll

```tsx
<DataGrid
  rowData={[]}
  columnDefs={columns}
  infiniteScroll={{
    enabled: true,
    blockSize: 100,
    totalRows: 10000,
    onLoadMore: async (startRow, endRow) => {
      const res = await api.get(`/data?offset=${startRow}&limit=${endRow - startRow}`);
      return res.data;
    },
  }}
/>
```

---

## Component Sizing

All interactive controls support a shared `size` prop via the `ComponentSize` type:

| Size | Height | Use case |
|------|--------|----------|
| `'sm'` | 32px | DataGrid cells, compact toolbars, dense forms |
| `'md'` | 40px | Default for all standalone forms and page actions |
| `'lg'` | 48px | Hero sections, spacious layouts, onboarding flows |

```tsx
import { Button, InputField, SingleSelect } from '@procurementpartners/lp-ui-components';

<Button size="sm">Compact</Button>
<InputField label="Name" size="lg" />
<SingleSelect label="Role" size="sm" options={roles} />
```

---

## Theming

All components use CSS custom properties from `tokens.css`. Override at `:root` to re-theme:

```css
:root {
  --lp-color-primary: #005390;
  --lp-color-primary-hover: #032843;
  --lp-color-danger: #dc2626;
  --lp-color-success: #16a34a;
  --lp-color-border: #e3e6ed;
  --lp-font-family: "Nunito Sans", "Open Sans", Arial, sans-serif;
  --lp-radius: 6px;
}
```

See `src/tokens.css` for the full token list.

---

## Development

```bash
npm install          # Install dependencies
npm run storybook    # Visual development + documentation (http://localhost:6006)
npm run test         # Unit tests (Vitest, single run)
npm run test:watch   # Unit tests (watch mode)
npm run build        # Build library (ES + CJS + types + IIFE)
npm run lint         # ESLint
npm run format       # Prettier format
npm run format:check # Prettier check
```

---

## Tech Stack

- **React 18/19** — Component framework (peer dependency supports both)
- **AG Grid 36 Enterprise** — DataGrid component
- **TypeScript 6** — Type safety with full declarations
- **Vite 8** — Build tool (ES + CJS + IIFE outputs)
- **Storybook 10** — Visual testing & documentation
- **Vitest 4** — Unit testing
- **fast-check** — Property-based testing

---

## Project Structure

```
src/
├── components/
│   ├── atoms/                        # Single-purpose primitives
│   │   ├── Button/
│   │   ├── CheckboxField/
│   │   ├── Icon/
│   │   ├── InputField/
│   │   ├── RadioField/
│   │   ├── SingleSelect/
│   │   ├── SwitchField/
│   │   ├── Tag/
│   │   └── TextareaField/
│   └── molecules/                    # Composed from atoms, complex state
│       ├── AlertInlineMessage/
│       ├── Breadcrumb/
│       ├── CheckboxGroup/
│       ├── CheckboxTree/
│       ├── DataGrid/
│       │   ├── DataGrid.tsx          # Main grid component
│       │   ├── DataGrid.styles.ts    # Design-system CSS
│       │   ├── paginationSync.ts     # External pagination sync utility
│       │   ├── treeFilterUtils.ts    # Tree filter data transformation utility
│       │   ├── theme.ts             # AG Grid Theming API config
│       │   ├── types.ts             # TypeScript interfaces
│       │   ├── DataGridWebComponent.ts
│       │   └── register.ts
│       ├── DateRangePicker/
│       ├── Drawer/
│       ├── FileUpload/
│       ├── Modal/
│       ├── MultiSelect/
│       ├── RadioGroup/
│       ├── Tabs/
│       ├── Toast/
│       └── Tooltip/
├── tokens.ts                         # ComponentSize + control height helpers
├── tokens.css                        # Convergence design-system CSS custom properties
├── global.ts                         # Auto-register all Web Components (IIFE entry)
└── index.ts                          # Library barrel export
```

---

## Versioning & Publishing

Follows [Semantic Versioning](https://semver.org/). Use the release scripts which handle version bump, changelog, build, publish, and git tagging in one step:

```bash
npm run release:patch    # Bug fixes (0.1.0 → 0.1.1)
npm run release:minor    # New features (0.1.0 → 0.2.0)
npm run release:major    # Breaking changes (0.1.0 → 1.0.0)
```

Each release command:
1. Checks for a clean git working directory
2. Bumps the version in `package.json`
3. Generates a CHANGELOG entry from git commits since the last tag
4. Runs tests
5. Builds the library
6. Commits `package.json` + `CHANGELOG.md`
7. Creates a git tag (`v0.2.0`)
8. Publishes to GitHub Packages
9. Pushes the commit and tag

To unpublish a version:
```bash
npm unpublish @procurementpartners/lp-ui-components@0.1.0 --registry=https://npm.pkg.github.com
```
