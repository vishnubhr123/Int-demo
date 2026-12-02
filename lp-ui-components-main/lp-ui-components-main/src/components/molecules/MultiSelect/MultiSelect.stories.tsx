import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { MultiSelect } from './MultiSelect';
import type { MultiSelectOption } from './types';

const departmentOptions: MultiSelectOption[] = [
  { value: 'eng', label: 'Engineering' },
  { value: 'sales', label: 'Sales' },
  { value: 'marketing', label: 'Marketing' },
  { value: 'finance', label: 'Finance' },
  { value: 'hr', label: 'Human Resources' },
  { value: 'ops', label: 'Operations' },
  { value: 'legal', label: 'Legal' },
  { value: 'product', label: 'Product' },
];

const facilityOptions: MultiSelectOption[] = [
  { value: 'us-east', label: 'US East', depth: 0 },
  { value: 'us-east-ny', label: 'New York', depth: 1 },
  { value: 'us-east-bos', label: 'Boston', depth: 1 },
  { value: 'us-west', label: 'US West', depth: 0 },
  { value: 'us-west-sf', label: 'San Francisco', depth: 1 },
  { value: 'us-west-la', label: 'Los Angeles', depth: 1 },
  { value: 'eu', label: 'Europe', depth: 0 },
  { value: 'eu-lon', label: 'London', depth: 1 },
  { value: 'eu-par', label: 'Paris', depth: 1 },
  { value: 'eu-ber', label: 'Berlin', depth: 1 },
];

const meta: Meta<typeof MultiSelect> = {
  title: 'Molecules/MultiSelect/React',
  component: MultiSelect,
  tags: ['autodocs'],
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component: `
## MultiSelect

A searchable multi-value select with checkboxes, Select All, count badge, and footer actions.
Adapted from the \`LargeDataSelect\` pattern in \`ap-prototype\`.

### Features
- Search filtering with clear
- Checkbox indicators per option
- Select All / indeterminate state
- Count badge in trigger
- Footer with Clear/Done buttons
- Single mode (closes on select, check icon)
- Portal mode for DataGrid cells
- Hierarchical depth indentation
- Size prop (sm/md/lg)

### Usage
\`\`\`tsx
const [selected, setSelected] = useState<string[]>([]);

<MultiSelect
  label="Departments"
  options={options}
  selectedValues={selected}
  onOptionSelect={(opt) => {
    setSelected((prev) =>
      prev.includes(opt.value)
        ? prev.filter((v) => v !== opt.value)
        : [...prev, opt.value]
    );
  }}
  onSelectAll={(opts, nextSelected) => {
    setSelected(nextSelected ? opts.map(o => o.value) : []);
  }}
  onClearSelection={() => setSelected([])}
/>
\`\`\`
        `,
      },
    },
  },
  argTypes: {
    mode: { control: 'select', options: ['single', 'multi'] },
    size: { control: 'select', options: ['sm', 'md', 'lg'] },
    disabled: { control: 'boolean' },
    includeSearch: { control: 'boolean' },
    includeSelectAll: { control: 'boolean' },
    showFooter: { control: 'boolean' },
    portal: { control: 'boolean' },
  },
  decorators: [
    (Story) => (
      <div style={{ width: '300px', minHeight: '400px' }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof MultiSelect>;

/** Shared toggle hook used by all demo stories to reduce nesting. */
function useToggle(initial: string[] = []) {
  const [selected, setSelected] = useState<string[]>(initial);
  const toggle = (value: string) => {
    setSelected((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));
  };
  const selectAll = (opts: MultiSelectOption[], next: boolean) => {
    setSelected(next ? opts.map((o) => o.value) : []);
  };
  const clear = () => setSelected([]);
  return { selected, setSelected, toggle, selectAll, clear };
}
/** Default multi-select with all features. */
export const Default: Story = {
  render: () => {
    const Demo = () => {
      const { selected, toggle, selectAll, clear } = useToggle();
      return (
        <MultiSelect
          label="Departments"
          options={departmentOptions}
          selectedValues={selected}
          onOptionSelect={(opt) => toggle(opt.value)}
          onSelectAll={selectAll}
          onClearSelection={clear}
          onDone={() => console.log('Done:', selected)}
        />
      );
    };
    return <Demo />;
  },
};

/** With pre-selected values. */
export const WithSelection: Story = {
  name: 'With Selection',
  render: () => {
    const Demo = () => {
      const { selected, toggle, selectAll, clear } = useToggle(['eng', 'sales', 'finance']);
      return (
        <MultiSelect
          label="Departments"
          options={departmentOptions}
          selectedValues={selected}
          onOptionSelect={(opt) => toggle(opt.value)}
          onSelectAll={selectAll}
          onClearSelection={clear}
        />
      );
    };
    return <Demo />;
  },
};

/** Hierarchical options with depth. */
export const Hierarchical: Story = {
  name: 'Hierarchical Options',
  render: () => {
    const Demo = () => {
      const { selected, toggle, selectAll, clear } = useToggle();
      return (
        <MultiSelect
          label="Facilities"
          options={facilityOptions}
          selectedValues={selected}
          onOptionSelect={(opt) => toggle(opt.value)}
          onSelectAll={selectAll}
          onClearSelection={clear}
        />
      );
    };
    return <Demo />;
  },
};

/** Single selection mode (closes on select, no checkboxes). */
export const SingleMode: Story = {
  name: 'Single Mode',
  render: () => {
    const Demo = () => {
      const { selected, setSelected } = useToggle();
      return (
        <MultiSelect
          label="Primary Department"
          mode="single"
          options={departmentOptions}
          selectedValues={selected}
          onOptionSelect={(opt) => setSelected([opt.value])}
        />
      );
    };
    return <Demo />;
  },
};

/** Compact size for DataGrid cells. */
export const CompactSize: Story = {
  name: 'Compact (sm)',
  render: () => {
    const Demo = () => {
      const { selected, toggle, selectAll, clear } = useToggle(['eng']);
      return (
        <MultiSelect
          ariaLabel="Departments"
          size="sm"
          options={departmentOptions}
          selectedValues={selected}
          onOptionSelect={(opt) => toggle(opt.value)}
          onSelectAll={selectAll}
          onClearSelection={clear}
        />
      );
    };
    return <Demo />;
  },
};

/** Portal mode for overflow:hidden containers. */
export const PortalMode: Story = {
  name: 'Portal Mode',
  render: () => {
    const Demo = () => {
      const { selected, toggle, selectAll, clear } = useToggle();
      return (
        <div
          style={{
            overflow: 'hidden',
            height: '60px',
            border: '1px dashed #cbd0dd',
            borderRadius: '6px',
            padding: '10px',
          }}
        >
          <p style={{ fontSize: 11, color: '#5a6484', margin: '0 0 4px' }}>
            Container has <code>overflow: hidden</code>
          </p>
          <MultiSelect
            ariaLabel="Departments"
            portal
            size="sm"
            options={departmentOptions}
            selectedValues={selected}
            onOptionSelect={(opt) => toggle(opt.value)}
            onSelectAll={selectAll}
            onClearSelection={clear}
          />
        </div>
      );
    };
    return <Demo />;
  },
};

/** Error state. */
export const ErrorState: Story = {
  name: 'Error State',
  render: () => (
    <MultiSelect
      label="Categories"
      options={departmentOptions}
      selectedValues={[]}
      errorText="At least one category is required"
      required
    />
  ),
};

/** Disabled state. */
export const Disabled: Story = {
  render: () => (
    <MultiSelect label="Locked Selection" options={departmentOptions} selectedValues={['eng', 'sales']} disabled />
  ),
};
