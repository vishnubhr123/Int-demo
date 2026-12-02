import { useEffect, useRef } from 'react';
import type { Meta, StoryObj } from '@storybook/react';
import { registerLargeDataSelectElement, LPLargeDataSelectElement } from './LargeDataSelectWebComponent';
import type { LargeDataSelectOption } from './types';

registerLargeDataSelectElement();

const OPTIONS: LargeDataSelectOption[] = [
  { value: 'f1', label: 'Riverside Medical Center', supportingText: '120 River Rd' },
  { value: 'f2', label: 'Lakeview Surgical', supportingText: '88 Lake Ave' },
  { value: 'f3', label: 'Downtown Clinic', supportingText: '5 Main St' },
  { value: 'f4', label: 'Northgate Rehabilitation', supportingText: '402 North Blvd' },
  { value: 'f5', label: 'Westpark Imaging', supportingText: '17 Park Ln' },
  { value: 'f6', label: 'Harbor Dialysis (inactive)', disabled: true },
];

/**
 * Drives a single `<lp-large-data-select>` imperatively, holding the controlled
 * state outside the element and feeding it back in through `config` on each event —
 * exactly how a plain-HTML / Angular / Vue consumer would use it.
 */
function WebComponentDemo() {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;
    host.innerHTML = '';

    const el = document.createElement('lp-large-data-select') as LPLargeDataSelectElement;
    el.setAttribute('label', 'Facilities');
    el.setAttribute('mode', 'multi');
    el.style.display = 'block';
    el.style.width = '300px';

    // Controlled state lives here; events push changes back through config.
    const state: { open: boolean; search: string; selected: string[] } = {
      open: false,
      search: '',
      selected: [],
    };

    const sync = () => {
      el.config = {
        options: OPTIONS,
        selectedValues: state.selected,
        state: state.open ? 'open' : 'default',
        searchValue: state.search,
        filterOptions: true,
      };
    };

    el.addEventListener('open-change', (e) => {
      state.open = (e as CustomEvent<{ open: boolean }>).detail.open;
      sync();
    });
    el.addEventListener('search-change', (e) => {
      state.search = (e as CustomEvent<{ value: string }>).detail.value;
      sync();
    });
    el.addEventListener('clear-search', () => {
      state.search = '';
      sync();
    });
    el.addEventListener('option-select', (e) => {
      const { option } = (e as CustomEvent<{ option: LargeDataSelectOption }>).detail;
      state.selected = state.selected.includes(option.value)
        ? state.selected.filter((v) => v !== option.value)
        : [...state.selected, option.value];
      sync();
    });
    el.addEventListener('select-all', (e) => {
      const { visibleOptions, nextSelected } = (
        e as CustomEvent<{ visibleOptions?: LargeDataSelectOption[]; nextSelected?: boolean }>
      ).detail;
      const ids = (visibleOptions ?? OPTIONS).filter((o) => !o.disabled).map((o) => o.value);
      state.selected = nextSelected
        ? Array.from(new Set([...state.selected, ...ids]))
        : state.selected.filter((v) => !ids.includes(v));
      sync();
    });
    el.addEventListener('count-action', () => {
      state.selected = [];
      sync();
    });
    el.addEventListener('clear-selection', () => {
      state.selected = [];
      sync();
    });
    el.addEventListener('done', () => {
      state.open = false;
      sync();
    });

    host.appendChild(el);
    sync();
  }, []);

  return (
    <div style={{ padding: 20 }}>
      <h3 style={{ fontFamily: 'sans-serif', marginBottom: 12 }}>{'<lp-large-data-select>'} Web Component</h3>
      <p style={{ fontFamily: 'sans-serif', fontSize: 13, color: '#525b75', marginBottom: 16 }}>
        A fully controlled custom element. State is held outside and fed back through the{' '}
        <code>config</code> property on each emitted event.
      </p>
      <div ref={containerRef} />
    </div>
  );
}

const meta: Meta = {
  title: 'Molecules/LargeDataSelect/Web Component',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: `
## Web Component Usage

The control is available as \`<lp-large-data-select>\`. Because it is **controlled**,
the consumer holds the state and feeds it back through the \`config\` property on each
emitted event.

### Register
\`\`\`ts
import { registerLargeDataSelectElement } from 'lp-ui-components';
registerLargeDataSelectElement();
// or the side-effect entry:
import 'lp-ui-components/large-data-select';
\`\`\`

### Plain HTML + JS
\`\`\`html
<lp-large-data-select label="Facilities" mode="multi"></lp-large-data-select>
<script>
  const el = document.querySelector('lp-large-data-select');
  const state = { open: false, search: '', selected: [] };
  const sync = () => (el.config = {
    options: OPTIONS,
    selectedValues: state.selected,
    state: state.open ? 'open' : 'default',
    searchValue: state.search,
  });
  el.addEventListener('open-change', (e) => { state.open = e.detail.open; sync(); });
  el.addEventListener('option-select', (e) => { /* toggle e.detail.option.value */ sync(); });
  sync();
</script>
\`\`\`

### Attributes (primitive props)
| Attribute | Values | Description |
|-----------|--------|-------------|
| \`label\` | string | Visible field label (required) |
| \`mode\` | single, multi | Selection mode |
| \`count-action\` | clear, reset | Count summary action |
| \`placeholder\` | string | Trigger placeholder |
| \`state\` | default, focused, open, disabled, error, loading, empty | Controlled state (\`open\` opens the menu) |
| \`search-value\` | string | Controlled search query |
| \`include-search\` / \`include-select-all\` / \`show-footer\` / \`compact-list\` / \`filter-options\` / \`fit-to-container\` / \`disabled\` | boolean | Toggles |
| \`menu-width\` | string | Menu width (default 250px) |
| \`preferred-options-max-height\` | number | Clamped list height |

### JS \`config\` property
Assign a \`Partial<LargeDataSelectProps>\` (exported as \`LPLargeDataSelectConfig\`) for
complex props — \`options\`, \`selectedValues\`, \`selectedOptionSnapshots\`, \`menuStatus\`,
and callbacks. Assigning a new object replaces the previous config and re-renders.
\`config\` overrides the matching attribute.

### Events (bubble + composed)
| Event | detail |
|-------|--------|
| \`open-change\` | \`{ open }\` |
| \`search-change\` | \`{ value }\` |
| \`clear-search\` | — |
| \`option-select\` | \`{ option }\` |
| \`select-all\` | \`{ visibleOptions, nextSelected }\` |
| \`count-action\` | — |
| \`clear-selection\` | — |
| \`done\` | — |
        `,
      },
    },
  },
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => <WebComponentDemo />,
};
