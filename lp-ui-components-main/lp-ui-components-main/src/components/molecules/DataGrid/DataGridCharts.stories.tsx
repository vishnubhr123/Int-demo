import { useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import type { GridApi } from 'ag-grid-community';
import { DataGrid } from './DataGrid';
import type { DataGridChartType, LPColDef } from './types';

interface FacilityRow {
  facility: string;
  region: string;
  bedCount: number;
  staff: number;
  occupancy: number;
}

const REGIONS = ['North', 'South', 'East', 'West'];
const rows: FacilityRow[] = Array.from({ length: 24 }, (_, i) => ({
  facility: `Facility ${String(i + 1).padStart(2, '0')}`,
  region: REGIONS[i % REGIONS.length],
  bedCount: 40 + ((i * 37) % 160),
  staff: 20 + ((i * 53) % 90),
  occupancy: 55 + ((i * 17) % 45),
}));

const columns: LPColDef<FacilityRow>[] = [
  { field: 'facility', headerName: 'Facility', minWidth: 160 },
  { field: 'region', headerName: 'Region', minWidth: 120 },
  { field: 'bedCount', headerName: 'Bed Count', minWidth: 120, columnFilterType: 'number' },
  { field: 'staff', headerName: 'Staff', minWidth: 120, columnFilterType: 'number' },
  { field: 'occupancy', headerName: 'Occupancy %', minWidth: 140, columnFilterType: 'number' },
];

/**
 * Same columns with Facility as a link column (`type: 'link'`). Charts read the cell value, so the
 * facility name is still the chart category; only the cell display changes.
 */
const columnsWithFacilityLink: LPColDef<FacilityRow>[] = columns.map((col) =>
  col.field === 'facility'
    ? {
        ...col,
        type: 'link',
        linkConfig: { href: 'https://example.com/facilities/{facility}', target: '_blank' },
      }
    : col,
);

/**
 * Tall enough for the full 12-group Chart Range submenu: AG Grid keeps menus and the chart window
 * inside the grid, so a short grid clips them (and caps the chart window at 75% of the grid).
 */
const STORY_GRID_HEIGHT = 600;

/** The chart types approved for the Facilities grid in GRID-116 (FR-13.14). */
const FACILITIES_CHART_TYPES: DataGridChartType[] = [
  'bar',
  'stackedBar',
  'normalizedBar',
  'scatter',
  'bubble',
  'heatmap',
  'pie',
  'donut',
];

const meta: Meta<typeof DataGrid<FacilityRow>> = {
  title: 'Molecules/DataGrid/Charts',
  component: DataGrid,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: `
AG Grid Integrated Charts, opt-in per grid through the \`charts\` prop.

**How to use it:** select a range of cells (drag, Shift+click or Shift+arrow keys) → right-click → **Chart Range** →
pick a chart type. The right-click menu is Copy, Copy with Headers, Chart Range and Export.

| \`charts\` value | Result |
|---|---|
| omitted / \`false\` | Plain grid, unchanged |
| \`true\` | Every chart type |
| \`{ chartTypes: [...] }\` | Only the listed chart types (AG Grid \`ChartType\` ids) |
| \`{ chartAllRows: true }\` | Adds **Chart All Rows** to the menu (off by default) |

**Chart All Rows** (right-click, below Chart Range, opt-in) charts every displayed row — after filters and sorting —
without a selection, with the same chart types as Chart Range. **\`selectionAggregation\`** adds a status bar with Sum, Average, Count, Min and Max of the selected
cells, with or without charts.

In the chart window: **Settings** (chart type, LP theme), **Data** (categories, series, aggregation), **Format**,
and **Download** in the toolbar to save the chart as an image.

The chart code loads on demand the first time a chart grid mounts. If it fails to load, the grid still shows its
data without charts and \`onChartsError\` is called.
        `,
      },
    },
  },
};
export default meta;
type Story = StoryObj<typeof meta>;

/** Charts off — the grid behaves exactly as before, with the browser's own right-click menu. */
export const PlainGrid: Story = {
  render: () => <DataGrid<FacilityRow> rowData={rows} columnDefs={columns} height={STORY_GRID_HEIGHT} />,
};

/**
 * `charts={true}` — the product-design menu with all 12 chart groups under Chart Range.
 * Column sorting and the column (three-dots) menu are on; sorting with a chart open updates it live.
 * Facility is a link column (opens in a new tab); it still works as the chart category.
 */
export const AllChartTypes: Story = {
  render: () => (
    <DataGrid<FacilityRow>
      rowData={rows}
      columnDefs={columnsWithFacilityLink}
      height={STORY_GRID_HEIGHT}
      charts
      enableColumnMenu
      gridOptions={{ defaultColDef: { sortable: true } }}
    />
  ),
};

/** Only the chart types approved for the Facilities grid: Bar, X Y (Scatter, Bubble), Heatmap, Pie, Donut. */
export const RestrictedChartTypes: Story = {
  render: () => (
    <DataGrid<FacilityRow>
      rowData={rows}
      columnDefs={columns}
      height={STORY_GRID_HEIGHT}
      charts={{ chartTypes: FACILITIES_CHART_TYPES }}
      enableColumnMenu
      gridOptions={{ defaultColDef: { sortable: true } }}
    />
  ),
};

/** `chartAllRows: true` — adds Chart All Rows, with all 12 chart groups like Chart Range. */
export const ChartAllRowsOn: Story = {
  render: () => (
    <DataGrid<FacilityRow> rowData={rows} columnDefs={columns} height={STORY_GRID_HEIGHT} charts={{ chartAllRows: true }} />
  ),
};

/**
 * **Count per category** — the "facilities per region" scenario.
 *
 * A plain Series list only shows numeric columns, so you cannot chart a text column like Region directly.
 * To chart a count-per-category you must GROUP the rows: here the grid groups by `region` and aggregates a
 * count. The grouped rows then expose a numeric `count` value that IS chartable, with Region as the category.
 *
 * To test: with all groups collapsed (one row per region), select the Region column + the
 * **Facility Count** column across the group rows, right-click → Chart Range → Bar or Pie. You get one
 * bar/slice per region, sized by how many facilities are in it.
 * (Row Grouping is available because the full AG Grid Enterprise module set is registered.)
 */
export const CountPerRegion: Story = {
  render: () => (
    <DataGrid<FacilityRow>
      rowData={rows}
      columnDefs={[
        // Group by Region: the grid now has one group row per region.
        { field: 'region', headerName: 'Region', rowGroup: true, hide: true },
        { field: 'facility', headerName: 'Facility', minWidth: 160 },
        // The chartable number: a COUNT of facilities per region. `aggFunc: 'count'` makes the group row
        // show how many facilities fall in that region — this is the value you plot against Region.
        {
          field: 'facility',
          colId: 'facilityCount',
          headerName: 'Facility Count',
          minWidth: 150,
          aggFunc: 'count',
        } as LPColDef<FacilityRow>,
        { field: 'bedCount', headerName: 'Bed Count', minWidth: 120, aggFunc: 'sum' } as LPColDef<FacilityRow>,
      ]}
      height={STORY_GRID_HEIGHT}
      charts
      enableColumnMenu
      gridOptions={{
        autoGroupColumnDef: { headerName: 'Region', minWidth: 220 },
        groupDefaultExpanded: 0, // start collapsed: only the one-row-per-region group rows show
        defaultColDef: { sortable: true },
      }}
    />
  ),
};

/** `selectionAggregation` without charts — select cells to see Sum, Average, Count, Min and Max. */
export const SelectionAggregation: Story = {
  render: () => <DataGrid<FacilityRow> rowData={rows} columnDefs={columns} height={STORY_GRID_HEIGHT} selectionAggregation />,
};

/** Charts and selection aggregation together. Filter a column with a chart open to see it follow the filter. */
export const ChartsWithSelectionAggregation: Story = {
  render: () => (
    <DataGrid<FacilityRow>
      rowData={rows}
      columnDefs={columns}
      height={STORY_GRID_HEIGHT}
      charts={{ chartTypes: FACILITIES_CHART_TYPES }}
      selectionAggregation
    />
  ),
};

function LicenseCheckDemo() {
  const apiRef = useRef<GridApi | null>(null);
  return (
    <div>
      <p>
        Opens a Nightingale chart, which needs AG Charts Enterprise. With a valid key there is no watermark and no
        license message in the browser console.
      </p>
      <button
        type="button"
        data-testid="datagrid-charts-license-check-button"
        onClick={() =>
          apiRef.current?.createRangeChart({
            chartType: 'nightingale',
            cellRange: { rowStartIndex: 0, rowEndIndex: 7, columns: ['region', 'bedCount'] },
          })
        }
      >
        Open enterprise-only chart
      </button>
      <DataGrid<FacilityRow>
        rowData={rows}
        columnDefs={columns}
        height={STORY_GRID_HEIGHT}
        charts
        onGridReady={(api) => {
          apiRef.current = api as GridApi;
        }}
      />
    </div>
  );
}

/** License verification (gate G-2): open an enterprise-only chart type. */
export const LicenseCheck: Story = {
  render: () => <LicenseCheckDemo />,
};
