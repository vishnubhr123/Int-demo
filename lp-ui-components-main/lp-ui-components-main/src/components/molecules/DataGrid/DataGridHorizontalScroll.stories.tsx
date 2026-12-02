import type { Meta, StoryObj } from '@storybook/react';
import { DataGrid } from './DataGrid';
import {
  CustomLabelsDemo,
  IndependentGridsDemo,
  NarrowGridPopupLayeringDemo,
  NoOverflowDemo,
  OptOutDemo,
  PaginationFooterDemo,
  PinnedBottomRowsDemo,
  ScrubberContractDemo,
  type ScrollRow,
} from './DataGridHorizontalScroll.stories.fixtures';

// ─── Meta ────────────────────────────────────────────────────────────────────

const meta: Meta<typeof DataGrid<ScrollRow>> = {
  title: 'Molecules/DataGrid/Horizontal Scroll',
  component: DataGrid,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component: `
## DataGrid — Horizontal Scroll

The design-system horizontal scrubber: a compact floating handle 2px above AG Grid's native horizontal scrollbar, shown only while the columns overflow, so a wide grid scrolls sideways without hunting for the thin native scrollbar.

### React
\`\`\`tsx
import { DataGrid } from 'lp-ui-components';

// On by default: it appears only when the columns overflow.
<DataGrid rowData={rows} columnDefs={columns} />

// Off: no scrubber and no safe area.
<DataGrid rowData={rows} columnDefs={columns} horizontalScrubber={false} />

// Translated text.
<DataGrid
  rowData={rows}
  columnDefs={columns}
  horizontalScrubber={{
    ariaLabel: 'Desplazar la tabla horizontalmente',
    ariaValueText: (percent) => \`\${percent} % desplazado\`,
  }}
/>
\`\`\`

### Props
| Prop | Type | Default | Description |
|------|------|---------|-------------|
| \`horizontalScrubber\` | \`boolean \\| DataGridHorizontalScrubberConfig\` | \`true\` | \`false\` turns the scrubber off; a config object keeps it on with your text |
| \`horizontalScrubber.ariaLabel\` | \`string\` | \`'Scroll grid horizontally'\` | Accessible name |
| \`horizontalScrubber.ariaValueText\` | \`(percent: number) => string\` | "42% horizontally scrolled" | \`aria-valuetext\` from the scroll position (0–100) |

### CSS custom properties
Set on the grid or any ancestor.

| Property | Default | Description |
|----------|---------|-------------|
| \`--lp-datagrid-scrubber-pinned-bottom-offset\` | unset | Replaces the measured pinned-bottom clearance |
| \`--lp-datagrid-scrubber-row-clearance\` | \`56px\` | End-of-list safe area while the scrubber shows |
| \`--lp-datagrid-scrubber-radius\` | \`8px\` | Pill corner radius |
| \`--lp-datagrid-scrubber-shadow\` | \`0 4px 12px rgba(49, 55, 74, 0.22)\` | Pill shadow |
| \`--lp-datagrid-scrubber-gap\` | \`2px\` | Gap between the pill and the native scrollbar |

### Keyboard
- **Tab** – Focus the scrubber (\`role="scrollbar"\`, \`aria-controls\` names the grid)
- **← / →** – Scroll 40px
- **Page Up / Page Down** – Scroll 80% of the visible width (at least 40px)
- **Home / End** – Jump to the start / end

### Behavior
- A 76×20px pill inside a 76×40px drag target, centered over the position the native scrollbar's thumb would have; the chevrons are inert cues that dim at the start and end.
- Drag anywhere on it to scroll relative to where you pressed; a press without movement never scrolls. The native scrollbar is unchanged.
- While it shows, the grid reserves a 56px end-of-list safe area so the last row scrolls clear of it. It sits above pinned-bottom rows, the pagination footer and the selection status bar.
- Column menus, filter popups and the rows-per-page list stay above it, narrow grids included; it hides while the Row Size panel is open. Each grid is independent.
- The grid container contains horizontal overflow (\`min-width: 0; max-width: 100%; overflow-x: clip\`), so wide columns never scroll the page sideways.
- Not shown with \`gridOptions.enableRtl\`; the native scrollbar remains.

### Web Component
\`<lp-data-grid horizontal-scrubber="false">\`, the \`horizontalScrubber\` element property, or \`config.horizontalScrubber\`.

### Interaction tests
These demos are static: opening one does not drive the grid. The automated checks for each scenario, plus the \`<lp-data-grid>\` scrubber, live in **Molecules/DataGrid/Horizontal Scroll Interaction Tests**; each runs automatically when you open it.
        `,
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof DataGrid<ScrollRow>>;

// ─── Stories ─────────────────────────────────────────────────────────────────

/** The design-system horizontal scroll contract on a 390×246 grid: drag the scrubber, or focus it and use the keyboard. */
export const ScrubberContract: Story = {
  render: () => <ScrubberContractDemo />,
};

/** Pinned-bottom entry and summary rows stay clear of the scrubber; toggle them with the button above the grid. */
export const PinnedBottomRows: Story = {
  render: () => <PinnedBottomRowsDemo />,
};

/** A narrow 320px grid: column menu, set filter, rows-per-page list and row actions all paint above the scrubber; Row Size hides it. */
export const NarrowGridPopupLayering: Story = {
  render: () => <NarrowGridPopupLayeringDemo />,
};

/** Two overflowing grids: Row Size in grid A hides only grid A's scrubber; grid B keeps working. */
export const IndependentGrids: Story = {
  render: () => <IndependentGridsDemo />,
};

/** A paginated 480×360 grid: the scrubber sits 2px above the native scrollbar, clear of the footer. */
export const PaginationFooter: Story = {
  render: () => <PaginationFooterDemo />,
};

/** Columns that fit: no scrubber, no overflow attribute and no safe area. */
export const NoOverflow: Story = {
  render: () => <NoOverflowDemo />,
};

/** `horizontalScrubber={false}` on an overflowing grid: only AG Grid's native scrollbar remains. */
export const OptOut: Story = {
  render: () => <OptOutDemo />,
};

/** Translated accessible name and value text through `horizontalScrubber={{ ariaLabel, ariaValueText }}`. */
export const CustomLabels: Story = {
  render: () => <CustomLabelsDemo />,
};
