import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { SingleSelect } from './SingleSelect';
import type { SelectOption } from './types';

const departmentOptions: SelectOption[] = [
  { value: 'eng', label: 'Engineering' },
  { value: 'sales', label: 'Sales' },
  { value: 'marketing', label: 'Marketing' },
  { value: 'finance', label: 'Finance' },
  { value: 'hr', label: 'Human Resources' },
  { value: 'ops', label: 'Operations' },
];

const periodOptions: SelectOption[] = [
  { value: 'q1-2026', label: 'Q1 2026' },
  { value: 'q2-2026', label: 'Q2 2026' },
  { value: 'q3-2026', label: 'Q3 2026' },
  { value: 'q4-2026', label: 'Q4 2026' },
  { value: 'q1-2025', label: 'Q1 2025', disabled: true },
];

const meta: Meta<typeof SingleSelect> = {
  title: 'Atoms/SingleSelect/React',
  component: SingleSelect,
  parameters: {
    layout: 'centered',
    docs: {
      description: {
        component: `
## SingleSelect

A compact single-value select for filters, forms, and controls.

### React
\`\`\`tsx
import { SingleSelect } from 'lp-ui-components';

<SingleSelect
  label="Department"
  options={[
    { value: 'eng', label: 'Engineering' },
    { value: 'sales', label: 'Sales' },
  ]}
  value={dept}
  onChange={setDept}
/>
\`\`\`

### Web Component
\`\`\`html
<lp-single-select label="Department"></lp-single-select>
<script>
  const select = document.querySelector('lp-single-select');
  select.options = [{ value: 'eng', label: 'Engineering' }];
  select.addEventListener('value-change', (e) => console.log(e.detail.value));
</script>
\`\`\`

### Keyboard
- **Tab** – Focus the trigger
- **Enter / Space / Arrow Down** – Open listbox
- **Arrow Up/Down** – Navigate options
- **Enter / Space** – Select active option
- **Escape** – Close without changing
        `,
      },
    },
  },
  tags: ['autodocs'],
  argTypes: {
    size: { control: 'select', options: ['sm', 'md', 'lg'] },
    disabled: { control: 'boolean' },
    required: { control: 'boolean' },
  },
  decorators: [
    (Story) => (
      <div style={{ width: '280px', minHeight: '320px' }}>
        <Story />
      </div>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof SingleSelect>;

/**
 * Default select with placeholder
 */
export const Default: Story = {
  render: () => {
    const DefaultStory = () => {
      const [value, setValue] = useState<string | undefined>(undefined);
      return (
        <SingleSelect
          label="Department"
          options={departmentOptions}
          value={value}
          placeholder="Select department"
          onChange={setValue}
        />
      );
    };
    return <DefaultStory />;
  },
};

/**
 * Pre-selected value
 */
export const WithValue: Story = {
  name: 'With Value',
  render: () => {
    const ValueStory = () => {
      const [value, setValue] = useState('eng');
      return <SingleSelect label="Department" options={departmentOptions} value={value} onChange={setValue} />;
    };
    return <ValueStory />;
  },
};

/**
 * With disabled options
 */
export const DisabledOptions: Story = {
  name: 'Disabled Options',
  render: () => {
    const DisabledStory = () => {
      const [value, setValue] = useState('q2-2026');
      return (
        <SingleSelect
          label="Fiscal Period"
          options={periodOptions}
          value={value}
          onChange={setValue}
          helperText="Closed periods cannot be selected"
        />
      );
    };
    return <DisabledStory />;
  },
};

/**
 * Error state
 */
export const ErrorState: Story = {
  name: 'Error State',
  render: () => (
    <SingleSelect label="Category" options={departmentOptions} errorText="Please select a category" required />
  ),
};

/**
 * Disabled select
 */
export const Disabled: Story = {
  render: () => <SingleSelect label="Region" options={departmentOptions} value="eng" disabled />,
};

/**
 * Multiple selects in a filter bar
 */
export const FilterBar: Story = {
  name: 'Filter Bar',
  render: () => {
    const FilterStory = () => {
      const [dept, setDept] = useState<string | undefined>(undefined);
      const [period, setPeriod] = useState('q2-2026');
      return (
        <div style={{ display: 'flex', gap: '16px', width: '600px' }}>
          <div style={{ flex: 1 }}>
            <SingleSelect
              label="Department"
              options={departmentOptions}
              value={dept}
              placeholder="All"
              onChange={setDept}
            />
          </div>
          <div style={{ flex: 1 }}>
            <SingleSelect label="Period" options={periodOptions} value={period} onChange={setPeriod} />
          </div>
        </div>
      );
    };
    return <FilterStory />;
  },
};

/**
 * Portal mode — dropdown escapes overflow:hidden containers.
 * Use `portal` when rendering inside AG Grid cells or other clipped parents.
 */
export const PortalMode: Story = {
  name: 'Portal Mode (for DataGrid)',
  render: () => {
    const PortalStory = () => {
      const [value, setValue] = useState<string | undefined>(undefined);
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
          <p style={{ fontSize: 11, color: '#5a6484', margin: '0 0 8px' }}>
            This container has <code>overflow: hidden</code> — without <code>portal</code>, the dropdown is clipped.
          </p>
          <SingleSelect
            ariaLabel="Status"
            options={departmentOptions}
            value={value}
            placeholder="Select (portal)"
            onChange={setValue}
            portal
            size="sm"
          />
        </div>
      );
    };
    return <PortalStory />;
  },
};

/**
 * Without portal — dropdown is clipped by overflow:hidden parent.
 */
export const WithoutPortal: Story = {
  name: 'Without Portal (clipped)',
  render: () => {
    const ClippedStory = () => {
      const [value, setValue] = useState<string | undefined>(undefined);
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
          <p style={{ fontSize: 11, color: '#5a6484', margin: '0 0 8px' }}>
            Same container — but without <code>portal</code>. The dropdown is clipped.
          </p>
          <SingleSelect
            ariaLabel="Status"
            options={departmentOptions}
            value={value}
            placeholder="Select (no portal)"
            onChange={setValue}
            size="sm"
          />
        </div>
      );
    };
    return <ClippedStory />;
  },
};
