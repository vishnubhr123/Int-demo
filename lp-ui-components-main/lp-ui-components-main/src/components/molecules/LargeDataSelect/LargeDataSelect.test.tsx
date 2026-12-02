import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { LargeDataSelect } from './LargeDataSelect';
import type { LargeDataSelectOption, LargeDataSelectProps } from './types';

const OPTIONS: LargeDataSelectOption[] = [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Bravo', supportingText: '123 Main St' },
  { value: 'c', label: 'Charlie', disabled: true },
  { value: 'd', label: 'Delta' },
];

afterEach(cleanup);

/** Renders with sensible defaults; `state="open"` opens the menu (controlled). */
function renderLDS(overrides: Partial<LargeDataSelectProps> = {}) {
  const props: LargeDataSelectProps = {
    label: 'Facility',
    mode: 'multi',
    options: OPTIONS,
    ...overrides,
  };
  return render(<LargeDataSelect {...props} />);
}

describe('LargeDataSelect (controlled)', () => {
  it('renders the label and placeholder, menu closed by default', () => {
    renderLDS({ mode: 'single', placeholder: 'Pick one' });
    expect(screen.getByText('Facility')).toBeDefined();
    const trigger = screen.getByRole('combobox');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(within(trigger).getByText('Pick one')).toBeDefined();
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('requests open via onOpenChange when the trigger is clicked', () => {
    const onOpenChange = vi.fn();
    renderLDS({ onOpenChange });
    fireEvent.click(screen.getByRole('combobox'));
    expect(onOpenChange).toHaveBeenCalledWith(true);
  });

  it('single select fires onOptionSelect and requests close', () => {
    const onOptionSelect = vi.fn();
    const onOpenChange = vi.fn();
    renderLDS({
      mode: 'single',
      state: 'open',
      includeSearch: false,
      onOptionSelect,
      onOpenChange,
    });
    fireEvent.click(screen.getByRole('option', { name: /Alpha/ }));
    expect(onOptionSelect).toHaveBeenCalledWith(expect.objectContaining({ value: 'a' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('multi toggle fires onOptionSelect and does NOT request close (menu stays open)', () => {
    const onOptionSelect = vi.fn();
    const onOpenChange = vi.fn();
    renderLDS({ mode: 'multi', state: 'open', onOptionSelect, onOpenChange });
    fireEvent.click(screen.getByRole('option', { name: /Alpha/ }));
    expect(onOptionSelect).toHaveBeenCalledWith(expect.objectContaining({ value: 'a' }));
    // Only the explicit no close call — never a false (close) call from a toggle.
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it('select-all fires onSelectAll with selectable options and the next state', () => {
    const onSelectAll = vi.fn();
    renderLDS({ mode: 'multi', state: 'open', includeSelectAll: true, onSelectAll });
    fireEvent.click(screen.getByRole('button', { name: 'Select All' }));
    const [visible, nextSelected] = onSelectAll.mock.calls[0];
    // Disabled 'Charlie' is excluded from the selectable set.
    expect(visible.map((o: LargeDataSelectOption) => o.value)).toEqual(['a', 'b', 'd']);
    expect(nextSelected).toBe(true);
  });

  it('single mode renders a plain "All" row (no checkbox) when includeSelectAll is set, and it fires onSelectAll', () => {
    const onSelectAll = vi.fn();
    renderLDS({ mode: 'single', state: 'open', includeSelectAll: true, includeSearch: false, onSelectAll });
    const allRow = screen.getByRole('button', { name: 'All' });
    // Single-mode "All" is a plain row — no checkbox indicator.
    expect(allRow.querySelector('.lp-large-data-select__checkbox')).toBeNull();
    fireEvent.click(allRow);
    expect(onSelectAll).toHaveBeenCalledTimes(1);
  });

  it('single mode does NOT render a select-all row by default (includeSelectAll unset)', () => {
    renderLDS({ mode: 'single', state: 'open', includeSearch: false });
    expect(screen.queryByRole('button', { name: 'All' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Select All' })).toBeNull();
  });

  it('controlled search: input reflects searchValue and change/clear emit callbacks', () => {
    const onSearchChange = vi.fn();
    const onClearSearch = vi.fn();
    renderLDS({
      state: 'open',
      searchValue: 'br',
      filterOptions: true,
      onSearchChange,
      onClearSearch,
    });
    const input = screen.getByRole('searchbox', { name: 'Search Facility' }) as HTMLInputElement;
    expect(input.value).toBe('br');
    // Local filtering applied against the controlled query.
    expect(screen.getByRole('option', { name: /Bravo/ })).toBeDefined();
    expect(screen.queryByRole('option', { name: /Alpha/ })).toBeNull();

    fireEvent.change(input, { target: { value: 'bra' } });
    expect(onSearchChange).toHaveBeenCalledWith('bra');

    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(onClearSearch).toHaveBeenCalledTimes(1);
  });

  it('filterOptions=false renders options as-is (remote filtering)', () => {
    renderLDS({ state: 'open', filterOptions: false, searchValue: 'zzz' });
    // No local filtering, so every option still renders.
    expect(screen.getAllByRole('option')).toHaveLength(OPTIONS.length);
  });

  it('open search: local filtering narrows the list but preserves selection; clearing restores the full list', () => {
    // Selected 'a' (Alpha) is kept selected even while a query filters it out of view.
    const { rerender } = render(
      <LargeDataSelect
        label="Facility"
        mode="multi"
        options={OPTIONS}
        state="open"
        filterOptions
        selectedValues={['a']}
        searchValue="br"
      />,
    );
    // 'br' matches only Bravo; Alpha is hidden but still the selected value.
    expect(screen.getByRole('option', { name: /Bravo/ })).toBeDefined();
    expect(screen.queryByRole('option', { name: /Alpha/ })).toBeNull();
    expect(screen.getByRole('option', { name: /Bravo/ }).getAttribute('aria-selected')).toBe('false');

    // Clearing the query restores the full list; Alpha reappears still selected.
    rerender(
      <LargeDataSelect
        label="Facility"
        mode="multi"
        options={OPTIONS}
        state="open"
        filterOptions
        selectedValues={['a']}
        searchValue=""
      />,
    );
    const alpha = screen.getByRole('option', { name: /Alpha/ });
    expect(alpha.getAttribute('aria-selected')).toBe('true');
  });

  it.each([
    ['loading', 'Loading…'],
    ['empty', 'No matching options'],
    ['error', 'Something went wrong'],
    ['minimum-query', 'Type at least 2 characters'],
  ] as const)('renders the %s menuStatus in place of the option list', (kind, defaultMessage) => {
    renderLDS({ state: 'open', menuStatus: { kind } });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.getByText(defaultMessage)).toBeDefined();
  });

  it('menuStatus honors a custom message', () => {
    renderLDS({ state: 'open', menuStatus: { kind: 'minimum-query', message: 'Type at least 2 characters' } });
    expect(screen.getByText('Type at least 2 characters')).toBeDefined();
  });

  it('resolves trigger labels from selectedOptionSnapshots when options are filtered/remote', () => {
    renderLDS({
      mode: 'single',
      options: [], // remote list is empty right now
      selectedValues: ['x'],
      selectedOptionSnapshots: [{ value: 'x', label: 'Snapshot Label' }],
    });
    expect(within(screen.getByRole('combobox')).getByText('Snapshot Label')).toBeDefined();
  });

  it('multi with 2+ selected shows the first option label + ellipsis (not "N selected")', () => {
    renderLDS({ mode: 'multi', selectedValues: ['a', 'd'] });
    const trigger = screen.getByRole('combobox');
    // First selected option (Alpha) followed by an ellipsis — never "2 selected".
    expect(trigger.textContent).toContain('Alpha…');
    expect(trigger.textContent).not.toContain('2 selected');
  });

  it('multi with exactly 1 selected shows that label and NO count badge (chevron only)', () => {
    renderLDS({ mode: 'multi', selectedValues: ['a'] });
    const trigger = screen.getByRole('combobox');
    expect(trigger.textContent).toContain('Alpha');
    // No count badge at 0/1 selections, in open or closed state.
    expect(document.querySelector('.lp-large-data-select__count-badge')).toBeNull();
    expect(document.querySelector('.lp-large-data-select__chevron')).not.toBeNull();
  });

  it('multi with 0 selected shows the placeholder and NO count badge', () => {
    renderLDS({ mode: 'multi', selectedValues: [], placeholder: 'Pick some' });
    expect(within(screen.getByRole('combobox')).getByText('Pick some')).toBeDefined();
    expect(document.querySelector('.lp-large-data-select__count-badge')).toBeNull();
  });

  it('shows a multi-select count summary with a clear count action using countActionLabel', () => {
    const onCountAction = vi.fn();
    renderLDS({
      mode: 'multi',
      state: 'open', // count number is shown while the menu is open
      selectedValues: ['a', 'd'],
      countAction: 'clear',
      countActionLabel: 'Clear filters',
      onCountAction,
    });
    const countBtn = screen.getByRole('button', { name: 'Clear filters' });
    expect(countBtn.querySelector('.lp-large-data-select__count-badge-num')?.textContent).toBe('2');
    fireEvent.click(countBtn);
    expect(onCountAction).toHaveBeenCalledTimes(1);
  });

  it('reset count action shows the reset (rotate-left) icon when the menu is CLOSED (no count)', () => {
    const onCountAction = vi.fn();
    // Default state === closed.
    renderLDS({ mode: 'multi', selectedValues: ['a', 'd'], countAction: 'reset', onCountAction });
    const countBtn = screen.getByRole('button', { name: 'Reset 2 selected items' });
    expect(countBtn.querySelector('.lp-large-data-select__count-badge-icon-static .fa-rotate-left')).not.toBeNull();
    expect(countBtn.querySelector('.lp-large-data-select__count-badge-num')).toBeNull();
    fireEvent.click(countBtn);
    expect(onCountAction).toHaveBeenCalledTimes(1);
  });

  it('reset count action shows the selected count when the menu is OPEN (no reset icon)', () => {
    renderLDS({ mode: 'multi', state: 'open', selectedValues: ['a', 'd'], countAction: 'reset' });
    const countBtn = screen.getByRole('button', { name: 'Reset 2 selected items' });
    expect(countBtn.querySelector('.lp-large-data-select__count-badge-num')?.textContent).toBe('2');
    expect(countBtn.querySelector('.lp-large-data-select__count-badge-icon-static')).toBeNull();
  });

  it('clear count action shows the xmark icon when the menu is CLOSED (no count), and clicking it does not open the menu', () => {
    const onCountAction = vi.fn();
    const onOpenChange = vi.fn();
    // Default state === closed.
    renderLDS({ mode: 'multi', selectedValues: ['a', 'd'], countAction: 'clear', onCountAction, onOpenChange });
    const countBtn = screen.getByRole('button', { name: 'Clear 2 selected items' });
    expect(countBtn.querySelector('.lp-large-data-select__count-badge-icon-static .fa-xmark')).not.toBeNull();
    expect(countBtn.querySelector('.lp-large-data-select__count-badge-num')).toBeNull();
    fireEvent.click(countBtn);
    // The clear action fires, but the badge click never opens the dropdown.
    expect(onCountAction).toHaveBeenCalledTimes(1);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('clicking the count badge while the menu is OPEN runs the action without closing the menu', () => {
    const onCountAction = vi.fn();
    const onOpenChange = vi.fn();
    renderLDS({
      mode: 'multi',
      state: 'open',
      selectedValues: ['a', 'd'],
      countAction: 'clear',
      onCountAction,
      onOpenChange,
    });
    const countBtn = screen.getByRole('button', { name: 'Clear 2 selected items' });
    // mousedown must not bubble to the document outside-click handler (which would close).
    fireEvent.mouseDown(countBtn);
    fireEvent.click(countBtn);
    expect(onCountAction).toHaveBeenCalledTimes(1);
    // The badge never toggles the open state in either direction.
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('clear count action shows the selected count when the menu is OPEN (no xmark)', () => {
    renderLDS({ mode: 'multi', state: 'open', selectedValues: ['a', 'd'], countAction: 'clear' });
    const countBtn = screen.getByRole('button', { name: 'Clear 2 selected items' });
    expect(countBtn.querySelector('.lp-large-data-select__count-badge-num')?.textContent).toBe('2');
    expect(countBtn.querySelector('.lp-large-data-select__count-badge-icon-static')).toBeNull();
  });

  it('staticCountBadge renders a plain count indicator — no action button, no reset/clear icon', () => {
    const onCountAction = vi.fn();
    // Closed + reset action would normally show the reload icon; staticCountBadge suppresses it.
    renderLDS({
      mode: 'multi',
      selectedValues: ['a', 'd'],
      countAction: 'reset',
      staticCountBadge: true,
      onCountAction,
    });
    // It is not a button, and shows no reset/clear icon — just the count.
    expect(screen.queryByRole('button', { name: /Reset|Clear/ })).toBeNull();
    const badge = document.querySelector('.lp-large-data-select__count-badge--static');
    expect(badge).not.toBeNull();
    expect(badge?.querySelector('.lp-large-data-select__count-badge-num')?.textContent).toBe('2');
    expect(badge?.querySelector('.lp-large-data-select__count-badge-icon-static')).toBeNull();
  });

  it('footer Clear/Done fire their callbacks; Done also requests close', () => {
    const onClearSelection = vi.fn();
    const onDone = vi.fn();
    const onOpenChange = vi.fn();
    renderLDS({
      mode: 'multi',
      state: 'open',
      showFooter: true,
      onClearSelection,
      onDone,
      onOpenChange,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Clear Selection' }));
    expect(onClearSelection).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('does not fire onOptionSelect for a disabled option', () => {
    const onOptionSelect = vi.fn();
    renderLDS({ mode: 'single', state: 'open', includeSearch: false, onOptionSelect });
    fireEvent.click(screen.getByRole('option', { name: /Charlie/ }));
    expect(onOptionSelect).not.toHaveBeenCalled();
  });

  it('disabled control cannot open and marks the trigger disabled', () => {
    const onOpenChange = vi.fn();
    renderLDS({ disabled: true, onOpenChange });
    const trigger = screen.getByRole('combobox') as HTMLButtonElement;
    expect(trigger.disabled).toBe(true);
    fireEvent.click(trigger);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('wires ariaDescribedBy onto the trigger', () => {
    renderLDS({ ariaDescribedBy: 'help-text' });
    expect(screen.getByRole('combobox').getAttribute('aria-describedby')).toBe('help-text');
  });

  it('forwards triggerRef to the trigger button', () => {
    const ref = { current: null as HTMLButtonElement | null };
    renderLDS({ triggerRef: ref });
    expect(ref.current).toBeInstanceOf(HTMLButtonElement);
    expect(ref.current?.getAttribute('role')).toBe('combobox');
  });

  it('ArrowDown on a closed control requests open', () => {
    const onOpenChange = vi.fn();
    renderLDS({ onOpenChange });
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'ArrowDown' });
    expect(onOpenChange).toHaveBeenCalledWith(true);
  });

  it('Arrow navigation sets aria-activedescendant and Enter selects the active option, skipping disabled', () => {
    const onOptionSelect = vi.fn();
    renderLDS({ mode: 'single', state: 'open', includeSearch: false, onOptionSelect });
    const trigger = screen.getByRole('combobox');
    // Down -> Alpha(0), Down -> Bravo(1), Down -> skip disabled Charlie(2) -> Delta(3)
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(trigger.getAttribute('aria-activedescendant')).toMatch(/-option-3$/);
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(onOptionSelect).toHaveBeenCalledWith(expect.objectContaining({ value: 'd' }));
  });

  it('Escape closes the menu and returns focus to the trigger', () => {
    const onOpenChange = vi.fn();
    renderLDS({ state: 'open', includeSearch: false, onOpenChange });
    const trigger = screen.getByRole('combobox');
    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(document.activeElement).toBe(trigger);
  });

  it('compactList suppresses the search field even when includeSearch is true', () => {
    renderLDS({ state: 'open', compactList: true, includeSearch: true });
    expect(screen.queryByRole('searchbox')).toBeNull();
  });

  it('renders option supportingText as a secondary line', () => {
    renderLDS({ state: 'open', includeSearch: false });
    expect(screen.getByText('123 Main St')).toBeDefined();
  });
});
