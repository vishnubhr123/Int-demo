import { useMemo, useRef, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { LargeDataSelect } from './LargeDataSelect';
import type { LargeDataSelectMenuStatus, LargeDataSelectOption, LargeDataSelectProps } from './types';
import { Button } from '../../atoms/Button';

const FACILITIES: LargeDataSelectOption[] = [
  { value: 'f1', label: 'Riverside Medical Center', supportingText: '120 River Rd, Springfield' },
  { value: 'f2', label: 'Lakeview Surgical', supportingText: '88 Lake Ave, Shelbyville' },
  { value: 'f3', label: 'Downtown Clinic', supportingText: '5 Main St, Capital City' },
  { value: 'f4', label: 'Northgate Rehabilitation', supportingText: '402 North Blvd, Ogdenville' },
  { value: 'f5', label: 'Westpark Imaging', supportingText: '17 Park Ln, North Haverbrook' },
  { value: 'f6', label: 'Eastside Pharmacy', supportingText: '9 East St, Springfield' },
  { value: 'f7', label: 'Summit Orthopedics', supportingText: '300 Hill Rd, Shelbyville' },
  { value: 'f8', label: 'Harbor Dialysis (inactive)', disabled: true },
];

const TREE: LargeDataSelectOption[] = [
  { value: 'na', label: 'North America', depth: 0 },
  { value: 'us', label: 'United States', depth: 1 },
  { value: 'ca-state', label: 'California', depth: 2 },
  { value: 'ny-state', label: 'New York', depth: 2 },
  { value: 'ca', label: 'Canada', depth: 1 },
  { value: 'eu', label: 'Europe', depth: 0 },
  { value: 'uk', label: 'United Kingdom', depth: 1 },
];

// Option set + app-owned defaults for the "Multi Select Reset Affordance" story.
const STATIONS: LargeDataSelectOption[] = [
  { value: 'blue', label: 'Blue Horizon' },
  { value: 'echo', label: 'Echo Valley' },
  { value: 'ion', label: 'Ion Beam' },
  { value: 'alpha', label: 'Alpha Point' },
  { value: 'celestial', label: 'Celestial Wave' },
  { value: 'gravity', label: 'Gravity Well', disabled: true },
];
const STATION_DEFAULTS = ['echo', 'ion'];

// Option set for the "Multi Select Open Search" and "Interactive Workflow" stories.
const STATUSES: LargeDataSelectOption[] = [
  { value: 'ready', label: 'Ready' },
  { value: 'needs-review', label: 'Needs Review' },
  { value: 'matched', label: 'Matched' },
  { value: 'exception', label: 'Exception' },
  { value: 'archived', label: 'Archived', disabled: true },
];

// Records for the "Interactive Workflow" composed preview. `status` maps to a STATUSES value.
type WorkflowRecord = { record: string; status: string; statusLabel: string; owner: string; amount: string };
const WORKFLOW_RECORDS: WorkflowRecord[] = [
  { record: 'Operations', status: 'ready', statusLabel: 'Ready', owner: 'Team A', amount: '$4,280.00' },
  { record: 'Facilities', status: 'needs-review', statusLabel: 'Needs Review', owner: 'Team B', amount: '$950.25' },
  { record: 'Supplies', status: 'exception', statusLabel: 'Exception', owner: 'Team C', amount: '$12.00' },
];
// App-owned default filter (matches the reference: Needs Review, Exception, Ready).
const WORKFLOW_DEFAULTS = ['ready', 'needs-review', 'exception'];

// Hierarchical single-select set for the "States" gallery. Enough rows to force the
// option list to scroll (the only interaction the frozen gallery allows).
const GALLERY_OPTIONS: LargeDataSelectOption[] = [
  { value: 'alpha', label: 'Alpha Point', depth: 0 },
  { value: 'blue', label: 'Blue Horizon', depth: 0 },
  { value: 'delta', label: 'Delta Spark', depth: 0 },
  { value: 'fusion-1', label: 'Fusion Core 1', depth: 0 },
  { value: 'fusion-1-1', label: 'Fusion Core 1.1', depth: 1 },
  { value: 'gamma', label: 'Gamma Ridge', depth: 0 },
  { value: 'helio', label: 'Helio Station', depth: 0 },
  { value: 'io', label: 'Io Terminal', depth: 0 },
  { value: 'juno', label: 'Juno Outpost', depth: 0 },
  { value: 'kilo', label: 'Kilo Base', depth: 0 },
];

// Short hierarchical set for the "Single Select Small Data" story — few enough rows that
// the compact list needs no search or scroll surface.
const SAVED_VIEWS: LargeDataSelectOption[] = [
  { value: 'alpha', label: 'Alpha Point', depth: 0 },
  { value: 'blue', label: 'Blue Horizon', depth: 0 },
  { value: 'delta', label: 'Delta Spark', depth: 0 },
  { value: 'fusion-1', label: 'Fusion Core 1', depth: 0 },
  { value: 'fusion-1-1', label: 'Fusion Core 1.1', depth: 1 },
];

// Remote "vendor directory" for the Vendor Compatibility story. The application owns
// the request; the component only renders the rows it is handed and reports search text.
const VENDOR_DIRECTORY: LargeDataSelectOption[] = [
  { value: 'acme', label: 'Acme Medical Supply', supportingText: '500 Industrial Pkwy, Columbus, OH' },
  { value: 'northstar', label: 'Northstar Clinical', supportingText: '12 Beacon Road, Cambridge, MA' },
  { value: 'beacon', label: 'Beacon Diagnostics', supportingText: '88 Harbor St, Boston, MA' },
  { value: 'bluegrass', label: 'Bluegrass Pharma', supportingText: '340 Derby Ln, Louisville, KY' },
  { value: 'cedar', label: 'Cedar Valley Labs', supportingText: '7 Pinecrest Ave, Portland, OR' },
];

/**
 * Resolve the Vendor story's in-menu status from the query length and remote result
 * count. Flat early returns (no nested ternary): a short query shows a minimum-query
 * gate, an empty result set shows an empty status, otherwise the option list renders.
 */
function resolveVendorMenuStatus(queryLength: number, resultCount: number): LargeDataSelectMenuStatus | undefined {
  if (queryLength < 2) {
    return { kind: 'minimum-query', message: 'Enter at least 2 characters to search vendors.' };
  }
  if (resultCount === 0) {
    return { kind: 'empty', message: 'No vendors match your search.' };
  }
  return undefined;
}

const meta: Meta<typeof LargeDataSelect> = {
  title: 'Molecules/LargeDataSelect/React',
  component: LargeDataSelect,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component: `
## LargeDataSelect

A searchable single / multi-select listbox built for large data sets, selected-count
summaries, and compact single selects. It is a **fully controlled** component — the
parent owns \`selectedValues\`, \`searchValue\`, and open state (\`state === 'open'\`),
and every change is emitted through the \`on*\` callbacks.

### React
\`\`\`tsx
import { LargeDataSelect } from 'lp-ui-components';

const [open, setOpen] = useState(false);
const [query, setQuery] = useState('');
const [values, setValues] = useState<string[]>([]);

<LargeDataSelect
  label="Facility"
  mode="multi"
  options={options}
  selectedValues={values}
  state={open ? 'open' : 'default'}
  searchValue={query}
  onOpenChange={setOpen}
  onSearchChange={setQuery}
  onOptionSelect={(o) =>
    setValues((v) => (v.includes(o.value) ? v.filter((x) => x !== o.value) : [...v, o.value]))
  }
/>
\`\`\`

### Keyboard
- **Enter / Space / ArrowDown** – open the menu
- **ArrowUp / ArrowDown** – move the active option (skips disabled, wraps)
- **Enter / Space** – select the active option
- **Escape** – close and return focus to the trigger

### menuStatus
Render a non-option state (\`loading\` / \`empty\` / \`error\` / \`minimum-query\`) in
place of the list — useful for remote search.
        `,
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    mode: { control: 'inline-radio', options: ['single', 'multi'] },
    countAction: { control: 'inline-radio', options: ['clear', 'reset'] },
    state: {
      control: 'select',
      options: ['default', 'focused', 'open', 'disabled', 'error', 'loading', 'empty'],
    },
    includeSearch: { control: 'boolean' },
    includeSelectAll: { control: 'boolean' },
    showFooter: { control: 'boolean' },
    compactList: { control: 'boolean' },
    fitToContainer: { control: 'boolean' },
  },
};

export default meta;
type Story = StoryObj<typeof LargeDataSelect>;

/**
 * Stateful harness that wires the controlled props to local state so the stories are
 * interactive. Handles open, search, single/multi selection, select-all, and footer.
 */
function ControlledLDS(props: Partial<LargeDataSelectProps> & Pick<LargeDataSelectProps, 'label' | 'mode'>) {
  const { options = FACILITIES, filterOptions = true, ...rest } = props;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [values, setValues] = useState<string[]>(rest.selectedValues ?? []);

  const visible = useMemo(() => {
    if (!filterOptions || !query.trim()) return options;
    const q = query.trim().toLowerCase();
    return options.filter((o) => o.label.toLowerCase().includes(q));
  }, [options, filterOptions, query]);

  return (
    <div style={{ width: 280 }}>
      <LargeDataSelect
        {...rest}
        options={options}
        filterOptions={filterOptions}
        selectedValues={values}
        state={rest.state ?? (open ? 'open' : 'default')}
        searchValue={query}
        onOpenChange={setOpen}
        onSearchChange={setQuery}
        onClearSearch={() => setQuery('')}
        onOptionSelect={(o) => {
          if (rest.mode === 'single') {
            setValues([o.value]);
          } else {
            setValues((v) => (v.includes(o.value) ? v.filter((x) => x !== o.value) : [...v, o.value]));
          }
        }}
        onSelectAll={(vis, next) => {
          const ids = (vis ?? visible).filter((o) => !o.disabled).map((o) => o.value);
          setValues((v) => (next ? Array.from(new Set([...v, ...ids])) : v.filter((x) => !ids.includes(x))));
        }}
        onCountAction={() => setValues([])}
        onClearSelection={() => setValues([])}
        onDone={() => setOpen(false)}
      />
    </div>
  );
}

/**
 * Shared controlled-state hook for the interactive stories. Owns `open`, `query`, and
 * `values`, computes the visible (locally filtered) options, and returns the full set of
 * wired `LargeDataSelect` controlled props plus a `lastAction` label. Every interactive
 * story configures only what differs (dataset, initial selection, single vs multi, how
 * the count action behaves) — the repeated open/search/selection/select-all wiring lives
 * here once.
 */
function useLdsController(opts: {
  options: LargeDataSelectOption[];
  mode: LargeDataSelectProps['mode'];
  initialValues?: string[];
  initialOpen?: boolean;
  filterOptions?: boolean;
  /** How the count-badge action behaves. 'clear' empties; 'reset' restores a default set. */
  countActionResetTo?: string[];
}) {
  const { options, mode, initialValues = [], initialOpen = false, filterOptions = true, countActionResetTo } = opts;
  const [open, setOpen] = useState(initialOpen);
  const [query, setQuery] = useState('');
  const [values, setValues] = useState<string[]>(initialValues);
  const [lastAction, setLastAction] = useState('None');

  const visible = useMemo(() => {
    if (!filterOptions || !query.trim()) return options;
    const q = query.trim().toLowerCase();
    return options.filter((o) => o.label.toLowerCase().includes(q));
  }, [options, filterOptions, query]);

  const controlledProps = {
    options,
    filterOptions,
    selectedValues: values,
    state: (open ? 'open' : 'default') as LargeDataSelectProps['state'],
    searchValue: query,
    onOpenChange: (next: boolean) => {
      setOpen(next);
      setLastAction(next ? 'Opened listbox' : 'Closed listbox');
    },
    onSearchChange: setQuery,
    onClearSearch: () => {
      setQuery('');
      setLastAction('Cleared search text');
    },
    onOptionSelect: (o: LargeDataSelectOption) => {
      if (mode === 'single') {
        setValues([o.value]);
      } else {
        setValues((v) => (v.includes(o.value) ? v.filter((x) => x !== o.value) : [...v, o.value]));
      }
      setLastAction(mode === 'single' ? o.label : `Toggled ${o.label}`);
    },
    onSelectAll: (vis?: LargeDataSelectOption[], next?: boolean) => {
      const ids = (vis ?? visible).filter((o) => !o.disabled).map((o) => o.value);
      setValues((v) => (next ? Array.from(new Set([...v, ...ids])) : v.filter((x) => !ids.includes(x))));
      setLastAction(next ? 'Selected all' : 'Cleared all');
    },
    onCountAction: () => {
      setValues(countActionResetTo ?? []);
      setLastAction(countActionResetTo ? 'Reset filters' : 'Cleared selected values');
    },
    onClearSelection: () => {
      setValues([]);
      setLastAction('Cleared selection');
    },
    onDone: () => {
      setOpen(false);
      setLastAction('Closed listbox');
    },
  };

  return { open, setOpen, query, setQuery, values, setValues, visible, lastAction, setLastAction, controlledProps };
}

/** Single-select with search. */
export const SingleSelect: Story = {
  name: 'Single Select Large Data',
  render: () => <ControlledLDS label="Facility" mode="single" placeholder="Select a facility" />,
};

/**
 * Single Select Small Data — a compact single select for short lists: it omits the search
 * field and uses the compact list surface (no scroll affordance). Selecting an option
 * closes the menu. Mirrors the design-system reference story.
 */
export const SingleSelectSmallData: Story = {
  name: 'Single Select Small Data',
  render: () => {
    const SmallDataStory = () => {
      const [open, setOpen] = useState(false);
      const [value, setValue] = useState<string>('blue');
      const [lastAction, setLastAction] = useState('Blue Horizon');

      return (
        <div style={{ width: 360, margin: '0 auto' }}>
          <p
            style={{
              fontFamily: 'sans-serif',
              fontSize: 13,
              color: '#525b75',
              margin: '0 0 16px',
              textAlign: 'center',
            }}
          >
            Interactive small-data single select. Short lists omit search and use the compact list surface.
          </p>

          <div
            style={{
              border: '1px solid #e3e6ed',
              borderRadius: 8,
              padding: 20,
              width: 300,
              margin: '0 auto',
              boxSizing: 'border-box',
            }}
          >
            <LargeDataSelect
              id="large-data-small-single-leaf"
              label="Saved View"
              mode="single"
              fitToContainer
              // Short list: compact surface, no search, no scroll affordance.
              compactList
              includeSearch={false}
              includeSelectAll
              options={SAVED_VIEWS}
              selectedValues={[value]}
              selectedOptionSnapshots={[{ value: 'blue', label: 'Blue Horizon' }]}
              state={open ? 'open' : 'default'}
              onOpenChange={(next) => {
                setOpen(next);
                setLastAction(next ? 'Opened listbox' : 'Closed listbox');
              }}
              onOptionSelect={(o) => {
                setValue(o.value);
                setLastAction(o.label);
              }}
            />

            <div style={{ fontFamily: 'sans-serif', fontSize: 13, color: '#31374a', marginTop: 14 }}>
              Last action: {lastAction}
            </div>
          </div>
        </div>
      );
    };
    return <SmallDataStory />;
  },
};

/** Multi-select with checkboxes, Select All, count summary, and footer. */
export const MultiSelect: Story = {
  name: 'Multi Select',
  render: () => <ControlledLDS label="Facilities" mode="multi" placeholder="Select facilities" />,
};

/** Multi-select pre-seeded so the count summary + clear action is visible. */
export const WithCountSummary: Story = {
  name: 'With Count Summary',
  render: () => (
    <ControlledLDS label="Facilities" mode="multi" selectedValues={['f1', 'f3', 'f5']} countAction="clear" />
  ),
};

/**
 * Multi Select Reset Affordance — while the menu is CLOSED the blue badge shows the
 * reset (reload) icon; activating it restores the app-owned defaults (not an empty
 * selection). While the menu is OPEN the badge shows the selected count. Mirrors the
 * design-system reference story. Starts closed so the reset icon is visible first.
 */
export const MultiSelectResetAffordance: Story = {
  name: 'Multi Select Reset Affordance',
  render: () => {
    const ResetStory = () => {
      // Reset restores the app-owned defaults rather than clearing to empty.
      const { controlledProps } = useLdsController({
        options: STATIONS,
        mode: 'multi',
        initialValues: STATION_DEFAULTS,
        countActionResetTo: STATION_DEFAULTS,
      });
      return (
        <div style={{ width: 280 }}>
          <LargeDataSelect
            id="large-data-reset-affordance"
            label="Facilities"
            mode="multi"
            countAction="reset"
            includeSearch
            includeSelectAll
            showFooter={false}
            {...controlledProps}
          />
        </div>
      );
    };
    return <ResetStory />;
  },
};

/**
 * Multi Select Open Search — an interactive open searchable multi-select. Typing
 * filters the option rows locally; clearing the search restores the full list
 * without changing the selected values. Mirrors the design-system reference story.
 */
export const MultiSelectOpenSearch: Story = {
  name: 'Multi Select Open Search',
  render: () => {
    const OpenSearchStory = () => {
      const { controlledProps } = useLdsController({
        options: STATUSES,
        mode: 'multi',
        initialValues: ['ready', 'matched'],
        initialOpen: true,
      });
      return (
        <div style={{ width: 280 }}>
          <LargeDataSelect
            id="large-data-open-search-leaf"
            label="Status"
            mode="multi"
            includeSearch
            includeSelectAll
            showFooter
            {...controlledProps}
          />
        </div>
      );
    };
    return <OpenSearchStory />;
  },
};

/**
 * Multi Select Clear Affordance — the blue count badge is a clear action. It appears
 * once two or more are selected; hover or focus it to reveal the × and click to clear
 * the selected values. With one selected the trigger shows that single label (no badge);
 * with none it shows the placeholder. Mirrors the design-system reference story.
 */
export const MultiSelectClearAffordance: Story = {
  name: 'Multi Select Clear Affordance',
  render: () => {
    const ClearAffordanceStory = () => {
      const { lastAction, controlledProps } = useLdsController({
        options: STATUSES,
        mode: 'multi',
        initialValues: ['ready', 'needs-review'],
        initialOpen: true,
      });
      return (
        <div style={{ maxWidth: 420 }}>
          <p style={{ fontFamily: 'sans-serif', fontSize: 13, color: '#525b75', margin: '0 0 16px' }}>
            Interactive clear affordance. Hover or focus the blue count badge to see the ×, then click to clear selected
            values.
          </p>

          <div
            style={{
              border: '1px solid #e3e6ed',
              borderRadius: 8,
              padding: 20,
              width: 300,
              boxSizing: 'border-box',
            }}
          >
            <LargeDataSelect
              id="large-data-clear-affordance"
              label="Status"
              mode="multi"
              countAction="clear"
              fitToContainer
              includeSearch
              includeSelectAll
              showFooter
              {...controlledProps}
            />

            <div style={{ fontFamily: 'sans-serif', fontSize: 13, color: '#31374a', marginTop: 14 }}>
              Last action: {lastAction}
            </div>
          </div>
        </div>
      );
    };
    return <ClearAffordanceStory />;
  },
};

/**
 * Multi Select One Selected — the one-selected state: the trigger shows the single
 * selected item's label (no count badge, since the badge only appears at two or more)
 * and opens into searchable multi-select behavior. Mirrors the design-system reference
 * story. Centered in the canvas.
 */
export const MultiSelectOneSelected: Story = {
  name: 'Multi Select One Selected',
  render: () => {
    const OneSelectedStory = () => {
      const { lastAction, controlledProps } = useLdsController({
        options: STATUSES,
        mode: 'multi',
        initialValues: ['ready'],
      });
      return (
        <div style={{ width: 420, margin: '0 auto' }}>
          <p
            style={{
              fontFamily: 'sans-serif',
              fontSize: 13,
              color: '#525b75',
              margin: '0 0 16px',
              textAlign: 'center',
            }}
          >
            Interactive one-selected state. The trigger shows the selected item label and opens into searchable
            multi-select behavior.
          </p>

          <div
            style={{
              border: '1px solid #e3e6ed',
              borderRadius: 8,
              padding: 20,
              width: 300,
              margin: '0 auto',
              boxSizing: 'border-box',
            }}
          >
            <LargeDataSelect
              id="large-data-one-selected"
              label="Status"
              mode="multi"
              fitToContainer
              includeSearch
              includeSelectAll
              showFooter
              {...controlledProps}
            />

            <div style={{ fontFamily: 'sans-serif', fontSize: 13, color: '#31374a', marginTop: 14 }}>
              Last action: {lastAction}
            </div>
          </div>
        </div>
      );
    };
    return <OneSelectedStory />;
  },
};

/**
 * Open Multi Select — an interactive open multi-select with search, Select All,
 * selected values, disabled rows, scroll affordance, and footer actions. Mirrors
 * the design-system reference story.
 */
export const OpenMultiSelect: Story = {
  name: 'Open Multi Select',
  render: () => {
    const OpenMultiStory = () => {
      const { controlledProps } = useLdsController({
        options: STATIONS,
        mode: 'multi',
        initialValues: ['blue', 'echo', 'ion'],
        initialOpen: true,
      });
      return (
        <div style={{ width: 280 }}>
          <LargeDataSelect
            id="large-data-open-multi"
            label="Select And Search Multiple"
            mode="multi"
            includeSearch
            includeSelectAll
            showFooter
            {...controlledProps}
          />
        </div>
      );
    };
    return <OpenMultiStory />;
  },
};

/**
 * Interactive Workflow — a composed preview: the large-data select controls a generic
 * data region (a Records panel) while its open menu overlays content without shifting
 * the surrounding layout. The reset badge and the Reset Filters button both restore the
 * app-owned default filter. Mirrors the design-system reference story.
 */
export const InteractiveWorkflow: Story = {
  name: 'Interactive Workflow',
  parameters: { layout: 'centered' },
  render: () => {
    const WorkflowStory = () => {
      // Reuse the shared controller; `values` is the active status filter here.
      const {
        values: filter,
        setValues: setFilter,
        setQuery,
        setLastAction,
        lastAction,
        controlledProps,
      } = useLdsController({
        options: STATUSES,
        mode: 'multi',
        initialValues: WORKFLOW_DEFAULTS,
      });

      // The data region reacts to the current filter — only records whose status is selected show.
      const visibleRecords = useMemo(() => WORKFLOW_RECORDS.filter((r) => filter.includes(r.status)), [filter]);

      const activeFilterLabels = STATUSES.filter((o) => filter.includes(o.value))
        .map((o) => o.label)
        .join(', ');

      const resetFilters = () => {
        setFilter(WORKFLOW_DEFAULTS);
        setQuery('');
        setLastAction('Reset filters');
      };

      return (
        <div style={{ width: 760, maxWidth: '100%', margin: '0 auto' }}>
          <p
            style={{
              fontFamily: 'sans-serif',
              fontSize: 13,
              color: '#525b75',
              margin: '0 0 16px',
              textAlign: 'center',
            }}
          >
            Composed workflow preview. The large-data select controls a generic data region while its open menu overlays
            content without shifting the surrounding layout.
          </p>

          <div
            style={{
              border: '1px solid #e3e6ed',
              borderRadius: 8,
              padding: 20,
              fontFamily: 'var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif)',
            }}
          >
            {/* Header row: title + the controlling LargeDataSelect + Reset Filters */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16 }}>
              <div>
                <div style={{ fontSize: 18, fontWeight: 800, color: '#31374a' }}>Records</div>
                <div style={{ fontSize: 13, color: '#525b75' }}>{visibleRecords.length} visible records</div>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 16 }}>
                <div style={{ width: 240 }}>
                  <LargeDataSelect
                    id="large-data-workflow"
                    label="Status"
                    mode="multi"
                    // The badge is a plain count indicator here — reset lives in the
                    // dedicated "Reset Filters" button, so no reload/clear icon on the badge.
                    staticCountBadge
                    fitToContainer
                    includeSearch
                    includeSelectAll
                    showFooter
                    {...controlledProps}
                  />
                </div>
                <Button variant="secondary" onClick={resetFilters}>
                  Reset Filters
                </Button>
              </div>
            </div>

            <div style={{ fontSize: 13, color: '#525b75', margin: '14px 0' }}>
              {lastAction === 'None'
                ? `Active filter: ${activeFilterLabels || 'none'}.`
                : `${lastAction}. Active filter: ${activeFilterLabels || 'none'}.`}
            </div>

            {/* Data region */}
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: 'left', color: '#525b75', borderBottom: '1px solid #e3e6ed' }}>
                  <th style={{ padding: '8px 4px', fontWeight: 700 }}>Record</th>
                  <th style={{ padding: '8px 4px', fontWeight: 700 }}>Status</th>
                  <th style={{ padding: '8px 4px', fontWeight: 700 }}>Owner</th>
                  <th style={{ padding: '8px 4px', fontWeight: 700, textAlign: 'right' }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {visibleRecords.map((r) => (
                  <tr key={r.record} style={{ borderBottom: '1px solid #f1f3f7', color: '#31374a' }}>
                    <td style={{ padding: '10px 4px' }}>{r.record}</td>
                    <td style={{ padding: '10px 4px' }}>{r.statusLabel}</td>
                    <td style={{ padding: '10px 4px' }}>{r.owner}</td>
                    <td style={{ padding: '10px 4px', textAlign: 'right' }}>{r.amount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    };
    return <WorkflowStory />;
  },
};

/**
 * Interactive — story for AI and implementation review. The selected-count clear
 * affordance is a real button that clears the selected values without closing or
 * clearing (resetting) the dropdown itself. While closed the badge shows the clear
 * (×) icon; clicking it clears but never opens the menu.
 */
export const Interactive: Story = {
  name: 'Interactive',
  render: () => {
    const InteractiveStory = () => {
      const { lastAction, controlledProps } = useLdsController({
        options: STATIONS,
        mode: 'multi',
        initialValues: ['blue', 'echo', 'ion'],
      });
      return (
        <div style={{ maxWidth: 520 }}>
          <p style={{ fontFamily: 'sans-serif', fontSize: 13, color: '#525b75', margin: '0 0 16px' }}>
            Interactive story for AI and implementation review. The selected-count clear affordance is a real button and
            clears selected values without closing or clearing the dropdown itself.
          </p>

          <div style={{ width: 280 }}>
            <LargeDataSelect
              id="large-data-interactive"
              label="Select And Search Multiple"
              mode="multi"
              countAction="clear"
              includeSearch
              includeSelectAll
              showFooter
              {...controlledProps}
            />
          </div>

          <div style={{ fontFamily: 'sans-serif', fontSize: 13, color: '#31374a', marginTop: 16 }}>
            Last large-data select action: {lastAction}
          </div>
        </div>
      );
    };
    return <InteractiveStory />;
  },
};

/**
 * Vendor Compatibility — proves the division of ownership: the application owns the
 * remote vendor request and the save behavior, while LargeDataSelect owns the canonical
 * row, status, selected-summary, and focus surfaces. Search is remote (the parent filters
 * by query), a minimum-query gate shows until 2+ characters are typed, the selected label
 * survives an empty remote list via `selectedOptionSnapshots`, and a failed save returns
 * focus to the trigger via `triggerRef`.
 */
export const VendorCompatibility: Story = {
  name: 'Vendor Compatibility',
  parameters: { layout: 'padded' },
  render: () => {
    const VendorStory = () => {
      const [open, setOpen] = useState(false);
      const [query, setQuery] = useState('');
      const [value, setValue] = useState<string>('acme');
      const [lastAction, setLastAction] = useState('None');
      const triggerRef = useRef<HTMLButtonElement>(null);

      // Keep a snapshot of the current selection so its label renders even when the
      // remote result set does not contain it (e.g. after a search narrows the list).
      const [snapshot, setSnapshot] = useState<LargeDataSelectOption[]>(() =>
        VENDOR_DIRECTORY.filter((o) => o.value === 'acme'),
      );

      // Remote search: fewer than 2 characters → the component shows a minimum-query
      // status; otherwise the application supplies the matching rows (filterOptions=false).
      const trimmed = query.trim();
      const remoteResults = useMemo(() => {
        if (trimmed.length < 2) return [];
        const q = trimmed.toLowerCase();
        return VENDOR_DIRECTORY.filter(
          (o) => o.label.toLowerCase().includes(q) || (o.supportingText ?? '').toLowerCase().includes(q),
        );
      }, [trimmed]);

      const menuStatus = resolveVendorMenuStatus(trimmed.length, remoteResults.length);

      const simulateFailedSave = () => {
        // The application owns the save. On failure it returns focus to the control the
        // user must revisit — the component exposes that surface via triggerRef.
        setLastAction('Save failed; returning focus to Vendor');
        triggerRef.current?.focus();
      };

      return (
        <div style={{ maxWidth: 760 }}>
          <p style={{ fontFamily: 'sans-serif', fontSize: 13, color: '#525b75', margin: '0 0 16px' }}>
            AP vendor compatibility proof. The application owns remote requests and save behavior; LargeDataSelect owns
            the canonical row, status, selected-summary, and focus surfaces.
          </p>

          <div
            style={{
              border: '1px solid #e3e6ed',
              borderRadius: 8,
              padding: 20,
              fontFamily: 'var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif)',
            }}
          >
            <p style={{ fontSize: 13, color: '#525b75', margin: '0 0 14px' }}>
              Search by vendor name or address. Selection does not commit until the consuming workflow confirms it.
            </p>

            {/* The Vendor select is a fixed-width field (not full-width); the save button
                spans the card below it — matching the reference layout. */}
            <div style={{ width: 300 }}>
              <LargeDataSelect
                id="vendor-compatibility-story"
                label="Vendor"
                mode="single"
                fitToContainer
                options={remoteResults}
                selectedValues={[value]}
                selectedOptionSnapshots={snapshot}
                state={open ? 'open' : 'default'}
                searchValue={query}
                searchPlaceholder="Search vendors…"
                includeSearch
                // Remote results — do not filter locally.
                filterOptions={false}
                menuStatus={menuStatus}
                triggerRef={triggerRef}
                onOpenChange={setOpen}
                onSearchChange={setQuery}
                onClearSearch={() => {
                  setQuery('');
                  setLastAction('Cleared vendor search');
                }}
                onOptionSelect={(o) => {
                  setValue(o.value);
                  setSnapshot([o]);
                  setLastAction(`Selected ${o.label}`);
                }}
              />
            </div>

            <style>{`.vendor-save-btn .lp-button { width: 100%; }`}</style>
            <div className="vendor-save-btn" style={{ marginTop: 14 }}>
              <Button variant="primary" onClick={simulateFailedSave}>
                Simulate failed save
              </Button>
            </div>

            <div style={{ fontSize: 13, color: '#31374a', marginTop: 14 }}>Last action: {lastAction}</div>
          </div>
        </div>
      );
    };
    return <VendorStory />;
  },
};

/**
 * States — a static gallery that renders every visual state of LargeDataSelect at once:
 * open/closed triggers, placeholder vs. one-selected vs. multi-selected summaries, the
 * open single and multi menus (with Select All, checkboxes, a disabled row, and footer).
 *
 * This is a frozen reference: the instances are rendered WITHOUT interaction callbacks,
 * so clicking a trigger, option, or footer button does nothing. Only scrolling an open
 * option list works (native overflow). It exists to review CSS/visuals side by side.
 */
export const States: Story = {
  name: 'States',
  parameters: { layout: 'padded' },
  render: () => {
    const panel: React.CSSProperties = {
      border: '1px solid #e3e6ed',
      borderRadius: 8,
      padding: 16,
      width: 300,
      boxSizing: 'border-box',
      fontFamily: 'var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif)',
    };
    const panelTitle: React.CSSProperties = {
      fontSize: 13,
      fontWeight: 800,
      color: '#31374a',
      margin: '0 0 12px',
    };
    // Spacer between stacked controls in a column (the component renders its own label).
    const stack: React.CSSProperties = { marginTop: 16 };
    // An open select's menu is absolutely positioned, so it would overlap the field
    // stacked below it. These wrappers reserve vertical room (label + trigger + the open
    // menu height) so the next field renders clear of the open dropdown — matching the
    // reference gallery. The two heights differ because the "one selected" menu has no
    // search row.
    const openSlotWithSearch: React.CSSProperties = { position: 'relative', minHeight: 430 };
    const openSlotNoSearch: React.CSSProperties = { position: 'relative', minHeight: 360 };

    return (
      <div style={{ maxWidth: 1000, margin: '0 auto' }}>
        <p
          style={{
            fontFamily: 'sans-serif',
            fontSize: 13,
            color: '#525b75',
            margin: '0 0 16px',
            textAlign: 'center',
          }}
        >
          Large-data selects are for searching, selecting, modifying, and clearing values from long lists. Summary
          behavior is governed: zero selected shows a placeholder, one selected shows the label, and two or more show
          the first selected item plus a blue count badge that becomes an × clear affordance on hover. This gallery is
          frozen — only scrolling an open list works.
        </p>

        <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-start', justifyContent: 'center' }}>
          {/* Column 1 — purpose + open single-select + closed single-select */}
          <div style={panel}>
            <div style={panelTitle}>Select from a large data set</div>
            <p style={{ fontSize: 12, color: '#525b75', margin: '0 0 12px' }}>
              Use this pattern when users need to choose facilities, vendors, GL codes, or other long option sets while
              keeping selected items visible.
            </p>
            <div style={openSlotWithSearch}>
              <LargeDataSelect
                label="Vendor"
                mode="single"
                fitToContainer
                options={GALLERY_OPTIONS}
                selectedValues={['delta']}
                selectedOptionSnapshots={[{ value: 'delta', label: 'Delta Spark' }]}
                state="open"
                includeSearch
                includeSelectAll
              />
            </div>
            <div style={stack}>
              <LargeDataSelect
                label="Select And Search Single"
                mode="single"
                fitToContainer
                options={GALLERY_OPTIONS}
                selectedValues={['delta']}
                selectedOptionSnapshots={[{ value: 'delta', label: 'Delta Spark' }]}
                state="default"
              />
            </div>
          </div>

          {/* Column 2 — closed empty multi + open "one selected" single + closed single */}
          <div style={panel}>
            <div style={panelTitle}>Multi-Select Trigger States</div>
            <LargeDataSelect
              label="Select And Search Multiple"
              mode="multi"
              fitToContainer
              options={STATIONS}
              selectedValues={[]}
              placeholder="Select items..."
              state="default"
            />
            <div style={{ ...stack, ...openSlotNoSearch }}>
              <LargeDataSelect
                label="One Selected"
                mode="single"
                fitToContainer
                options={GALLERY_OPTIONS}
                selectedValues={['blue']}
                selectedOptionSnapshots={[{ value: 'blue', label: 'Blue Horizon' }]}
                state="open"
                includeSearch={false}
                includeSelectAll
              />
            </div>
            <div style={stack}>
              <LargeDataSelect
                label="Select Single"
                mode="single"
                fitToContainer
                options={GALLERY_OPTIONS}
                selectedValues={['blue']}
                selectedOptionSnapshots={[{ value: 'blue', label: 'Blue Horizon' }]}
                state="default"
              />
            </div>
          </div>

          {/* Column 3 — open multi with count badge, Select All, checkboxes, footer */}
          <div style={panel}>
            <div style={panelTitle}>Large Data Multi-Select / Open</div>
            <LargeDataSelect
              label="Select And Search Multiple"
              mode="multi"
              fitToContainer
              options={STATIONS}
              selectedValues={['blue', 'echo', 'ion']}
              state="open"
              includeSearch
              includeSelectAll
              showFooter
            />
          </div>
        </div>
      </div>
    );
  },
};

/** Single-select rendering a shallow hierarchy via option depth. */
export const HierarchyTree: Story = {
  name: 'Hierarchy (depth)',
  render: () => <ControlledLDS label="Region" mode="single" options={TREE} />,
};

/** Compact single-select — no search, no scroll affordances. */
export const Compact: Story = {
  render: () => <ControlledLDS label="Status" mode="single" compactList options={FACILITIES.slice(0, 4)} />,
};

/** Fit-to-container: trigger + menu span the parent width. */
export const FitToContainer: Story = {
  name: 'Fit To Container',
  render: () => (
    <div style={{ width: 460 }}>
      <ControlledLDS label="Facilities" mode="multi" fitToContainer />
    </div>
  ),
};

/** Error state. */
export const ErrorState: Story = {
  name: 'Error State',
  render: () => <ControlledLDS label="Facility" mode="single" state="error" />,
};

/** Disabled control. */
export const Disabled: Story = {
  render: () => <ControlledLDS label="Facility" mode="single" disabled selectedValues={['f2']} />,
};

/**
 * menuStatus variants — the parent supplies pre-filtered remote results and drives
 * the in-menu status. Shown open with filtering disabled.
 */
export const MenuStatuses: Story = {
  name: 'Menu Statuses',
  render: () => (
    <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
      <div style={{ width: 250 }}>
        <LargeDataSelect
          label="Loading"
          mode="single"
          options={[]}
          state="open"
          filterOptions={false}
          menuStatus={{ kind: 'loading' }}
        />
      </div>
      <div style={{ width: 250 }}>
        <LargeDataSelect
          label="Minimum query"
          mode="single"
          options={[]}
          state="open"
          filterOptions={false}
          menuStatus={{ kind: 'minimum-query', message: 'Type at least 2 characters' }}
        />
      </div>
      <div style={{ width: 250 }}>
        <LargeDataSelect
          label="Empty"
          mode="single"
          options={[]}
          state="open"
          filterOptions={false}
          menuStatus={{ kind: 'empty' }}
        />
      </div>
      <div style={{ width: 250 }}>
        <LargeDataSelect
          label="Error"
          mode="single"
          options={[]}
          state="open"
          filterOptions={false}
          menuStatus={{ kind: 'error', message: 'Could not load results' }}
        />
      </div>
    </div>
  ),
};
