import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MixedReadWriteDataRow } from './MixedReadWriteDataRow';

afterEach(cleanup);

describe('MixedReadWriteDataRow', () => {
  it('renders a read-only label and value without an input or edit affordance', () => {
    const { container } = render(
      <MixedReadWriteDataRow rowId="platform" label="Platform:" values={[{ value: 'hybrent' }]} />,
    );
    expect(screen.getByRole('group', { name: 'Platform:' })).toBeTruthy();
    expect(screen.getByText('hybrent')).toBeTruthy();
    expect(container.querySelector('input')).toBeNull();
    expect(container.querySelector('[data-row-edit-affordance]')).toBeNull();
    expect(container.querySelector('.mixed-rw-row')?.getAttribute('data-editable')).toBe('false');
  });

  it('edits in place: the value is a text-styled input with the pencil affordance, committing on blur', () => {
    const onValueBlur = vi.fn();
    const { container } = render(
      <MixedReadWriteDataRow
        rowId="account"
        label="Account #"
        values={[{ value: 'ACT-1', editable: true, onValueBlur }]}
      />,
    );
    const input = screen.getByRole('textbox', { name: 'Account # value' }) as HTMLInputElement;
    expect(input.value).toBe('ACT-1');
    expect(input.className).toContain('mixed-rw-input');
    expect(container.querySelector('[data-row-edit-affordance="account"]')).toBeTruthy();
    fireEvent.change(input, { target: { value: 'ACT-2' } });
    fireEvent.blur(input);
    expect(onValueBlur).toHaveBeenCalledWith('ACT-2');
  });

  it('focuses the input when the value area padding is pressed', () => {
    const { container } = render(
      <MixedReadWriteDataRow rowId="po" label="PO:" values={[{ value: 'PO-1', editable: true }]} />,
    );
    const area = container.querySelector('[data-row-input-area="po"]') as HTMLElement;
    fireEvent.mouseDown(area);
    expect(document.activeElement).toBe(screen.getByRole('textbox', { name: 'PO: value' }));
  });

  it('applies numeric, emphasis and placeholder treatments and a separator', () => {
    const { container } = render(
      <MixedReadWriteDataRow
        rowId="total"
        label="Grand Total:"
        separator
        values={[
          { value: '$10.00', numeric: true, emphasis: true },
          { value: 'n/a', placeholder: true },
        ]}
      />,
    );
    const row = container.querySelector('.mixed-rw-row') as HTMLElement;
    expect(row.className).toContain('with-separator');
    expect(container.querySelector('.mixed-rw-row-content')?.className).toContain('multi-value');
    expect(screen.getByText('$10.00').className).toBe('mixed-rw-value numeric emphasis');
    expect(screen.getByText('n/a').className).toBe('mixed-rw-value placeholder');
  });

  it('shows a danger message as an alert and marks the row invalid', () => {
    const { container } = render(
      <MixedReadWriteDataRow
        rowId="sub"
        label="Subtotal:"
        values={[{ value: '1', editable: true }]}
        message={{ tone: 'danger', text: 'Enter a number.' }}
      />,
    );
    expect(screen.getByText('Enter a number.').closest('[role="alert"]')).toBeTruthy();
    const row = container.querySelector('.mixed-rw-row') as HTMLElement;
    expect(row.className).toContain('danger');
    expect(row.hasAttribute('aria-invalid')).toBe(false);
    expect(screen.getByRole('textbox', { name: 'Subtotal: value' }).getAttribute('aria-invalid')).toBe('true');
  });

  it('shows an indicator with its accessible name', () => {
    const { container } = render(
      <MixedReadWriteDataRow
        rowId="facility"
        label="Facility:"
        values={[{ value: 'Pinecrest' }]}
        indicator={{ label: 'Matched', tone: 'success' }}
      />,
    );
    expect(screen.getByRole('img', { name: 'Matched' })).toBeTruthy();
    expect(container.querySelector('.mixed-rw-row')?.className).toContain('has-indicator');
  });

  it('runs a trailing value action', () => {
    const onValueAction = vi.fn();
    render(
      <MixedReadWriteDataRow
        rowId="vendor"
        label="Vendor:"
        values={[{ value: 'Sysco' }]}
        valueAction={{ label: 'Choose vendor' }}
        onValueAction={onValueAction}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Choose vendor' }));
    expect(onValueAction).toHaveBeenCalledWith('vendor');
  });

  it('opens the selectable label menu, picks an option and closes with focus returned', () => {
    const onLabelSelect = vi.fn();
    render(
      <MixedReadWriteDataRow
        rowId="charge-new"
        label="Select a Charge..."
        labelSelectable
        labelPlaceholder
        labelSelectorLabel="Choose a charge type"
        labelOptions={[
          { id: 'tax', label: 'Tax (+)', description: 'Added to total' },
          { id: 'misc', label: 'Misc (-)', disabled: true },
        ]}
        onLabelSelect={onLabelSelect}
        values={[{ value: '0.00', editable: true, placeholder: true }]}
      />,
    );
    const trigger = screen.getByRole('button', { name: 'Choose a charge type' });
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(trigger);
    expect(screen.getByRole('listbox')).toBeTruthy();
    expect(screen.getByRole('option', { name: /Misc/ }).getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screen.getByRole('option', { name: /Misc/ }));
    expect(onLabelSelect).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('option', { name: /Tax/ }));
    expect(onLabelSelect).toHaveBeenCalledWith('charge-new', expect.objectContaining({ id: 'tax' }));
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('closes the label menu with Escape', () => {
    render(
      <MixedReadWriteDataRow
        rowId="c"
        label="Tax (+)"
        labelSelectable
        labelOptions={[{ id: 'tax', label: 'Tax (+)' }]}
        values={[{ value: '1' }]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Choose Tax (+) type' }));
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('injects its stylesheet once', () => {
    render(
      <>
        <MixedReadWriteDataRow rowId="a" label="A" values={[{ value: '1' }]} />
        <MixedReadWriteDataRow rowId="b" label="B" values={[{ value: '2' }]} />
      </>,
    );
    expect(document.querySelectorAll('#lp-mixed-rw-styles').length).toBeLessThanOrEqual(1);
  });

  it('masks a date as MM / DD / YYYY and commits an ISO date (DS date mask)', () => {
    const onValueCommit = vi.fn();
    const { container } = render(
      <MixedReadWriteDataRow
        rowId="invoiceDate"
        label="Invoice Date:"
        values={[{ value: '', editable: true, dataType: 'date', onValueCommit }]}
      />,
    );
    const input = screen.getByRole('textbox', { name: 'Invoice Date: value' }) as HTMLInputElement;
    expect(input.placeholder).toBe('MM / DD / YYYY');
    fireEvent.change(input, { target: { value: '11022026' } });
    expect(input.value).toBe('11 / 02 / 2026');
    fireEvent.blur(input);
    expect(onValueCommit).toHaveBeenCalledWith(
      expect.objectContaining({ dataType: 'date', isoDate: '2026-11-02', valid: true }),
    );
    expect(container.querySelector('[data-row-edit-affordance] .lp-icon, [data-row-edit-affordance] i')).toBeTruthy();
  });

  it('commits an impossible date as invalid', () => {
    const onValueCommit = vi.fn();
    render(
      <MixedReadWriteDataRow
        rowId="d"
        label="Due Date:"
        values={[{ value: '', editable: true, dataType: 'date', onValueCommit }]}
      />,
    );
    const input = screen.getByRole('textbox', { name: 'Due Date: value' });
    fireEvent.change(input, { target: { value: '02302026' } });
    fireEvent.blur(input);
    expect(onValueCommit).toHaveBeenCalledWith(
      expect.objectContaining({ isoDate: null, valid: false, reason: 'invalid-date' }),
    );
  });

  it('outlines the value for a stroke indicator without changing the row tone, and describes it', () => {
    const { container } = render(
      <MixedReadWriteDataRow
        rowId="account"
        label="Account #"
        values={[{ value: 'ACT-1', editable: true }]}
        indicator={{
          label: 'Low confidence',
          tone: 'danger',
          presentation: 'stroke',
          description: 'Below confidence threshold.',
        }}
      />,
    );
    const area = container.querySelector('[data-row-input-area="account"]') as HTMLElement;
    expect(area.className).toContain('mixed-rw-stroke-danger');
    expect(area.getAttribute('data-confidence-stroke')).toBe('danger');
    expect(container.querySelector('.mixed-rw-row')?.className).not.toContain('danger');
    expect(container.querySelector('.mixed-rw-indicator')).toBeNull();
    const input = screen.getByRole('textbox', { name: 'Account # value' });
    expect(document.getElementById(input.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      'Below confidence threshold.',
    );
  });

  it('opens a searchable value select, filters, and picks an option', () => {
    const onValueSelect = vi.fn();
    render(
      <MixedReadWriteDataRow
        rowId="facility"
        label="Facility:"
        values={[
          {
            value: 'Boise',
            selectOptions: [
              { value: '1', label: 'Boise' },
              { value: '2', label: 'Pinecrest' },
              { value: '3', label: 'Closed site', disabled: true },
            ],
            onValueSelect,
          },
        ]}
      />,
    );
    const trigger = screen.getByRole('button', { name: 'Choose Facility' });
    expect(trigger.getAttribute('aria-haspopup')).toBe('listbox');
    fireEvent.click(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const search = screen.getByRole('searchbox', { name: 'Search Facility' });
    expect(document.activeElement).toBe(search);
    expect(screen.getByRole('option', { name: 'Boise' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.change(search, { target: { value: 'pine' } });
    expect(screen.queryByRole('option', { name: 'Boise' })).toBeNull();
    fireEvent.click(screen.getByRole('option', { name: 'Pinecrest' }));
    expect(onValueSelect).toHaveBeenCalledWith({ value: '2', label: 'Pinecrest' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('closes the value select with Escape and ignores a disabled option', () => {
    const onValueSelect = vi.fn();
    render(
      <MixedReadWriteDataRow
        rowId="dept"
        label="Department:"
        values={[
          {
            value: 'Null',
            placeholder: true,
            selectOptions: [{ value: 'x', label: 'Closed', disabled: true }],
            onValueSelect,
          },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Choose Department' }));
    fireEvent.click(screen.getByRole('option', { name: 'Closed' }));
    expect(onValueSelect).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('opens the calendar from the date icon, applies a day and commits it like a typed date', () => {
    const onValueCommit = vi.fn();
    render(
      <MixedReadWriteDataRow
        rowId="dueDate"
        label="Due Date:"
        values={[{ value: '11 / 14 / 2026', editable: true, dataType: 'date', onValueCommit }]}
      />,
    );
    const trigger = screen.getByRole('button', { name: 'Open calendar for Due Date' });
    fireEvent.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Due Date' });
    expect(dialog.textContent).toContain('Single Day');
    expect(screen.getByRole('button', { name: '14 November 2026' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    fireEvent.click(screen.getByRole('button', { name: '3 December 2026' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onValueCommit).toHaveBeenCalledWith(expect.objectContaining({ isoDate: '2026-12-03', valid: true }));
    expect((screen.getByRole('textbox', { name: 'Due Date: value' }) as HTMLInputElement).value).toBe('12 / 03 / 2026');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('does not commit twice when the calendar applies the date the input already committed', () => {
    const onValueCommit = vi.fn();
    render(
      <MixedReadWriteDataRow
        rowId="dueDate"
        label="Due Date:"
        values={[{ value: '11 / 14 / 2026', editable: true, dataType: 'date', onValueCommit }]}
      />,
    );
    const input = screen.getByRole('textbox', { name: 'Due Date: value' });
    fireEvent.blur(input);
    expect(onValueCommit).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Open calendar for Due Date' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onValueCommit).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('portals the calendar into the shadow root that contains the row', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const shadow = host.attachShadow({ mode: 'open' });
    const mount = document.createElement('div');
    shadow.appendChild(mount);
    render(
      <MixedReadWriteDataRow
        rowId="dueDate"
        label="Due Date:"
        values={[{ value: '11 / 14 / 2026', editable: true, dataType: 'date' }]}
      />,
      { container: mount },
    );
    fireEvent.click(shadow.querySelector('button[aria-label="Open calendar for Due Date"]') as HTMLElement);
    expect(shadow.querySelector('[data-row-calendar]')).toBeTruthy();
    expect(document.body.querySelector(':scope > .mixed-rw-calendar-layer')).toBeNull();
    host.remove();
  });
  it('clears the date from the calendar and closes on Escape without changes', () => {
    const onValueCommit = vi.fn();
    render(
      <MixedReadWriteDataRow
        rowId="d"
        label="Invoice Date:"
        values={[{ value: '01 / 02 / 2026', editable: true, dataType: 'date', onValueCommit }]}
      />,
    );
    const trigger = screen.getByRole('button', { name: 'Open calendar for Invoice Date' });
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onValueCommit).not.toHaveBeenCalled();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(onValueCommit).toHaveBeenCalledWith(expect.objectContaining({ isoDate: null, reason: 'empty' }));
  });

  it('renders label options as radios with a one-line description (ap-prototype charge picker)', () => {
    const { container } = render(
      <MixedReadWriteDataRow
        rowId="c"
        label="Tax (+)"
        labelSelectable
        labelOptions={[
          { id: 'tax', label: 'Tax (+)', description: 'Always added to the invoice total.' },
          { id: 'discount', label: 'Discount (-)', description: 'Always subtracted from the invoice total.' },
        ]}
        values={[{ value: '1' }]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Choose Tax (+) type' }));
    // The menu is portalled to the body so later rows cannot cover it.
    expect(container.querySelectorAll('.mixed-rw-label-menu-radio')).toHaveLength(0);
    expect(document.body.querySelectorAll('.mixed-rw-label-menu-radio')).toHaveLength(2);
    expect(screen.getByRole('option', { name: /Tax/ }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTitle('Always subtracted from the invoice total.')).toBeTruthy();
  });
  it('shows a statusIndicator in the slot before the value without framing the row', () => {
    const { container } = render(
      <MixedReadWriteDataRow
        rowId="po"
        label="PO:"
        values={[{ value: 'PO-1' }]}
        indicator={{ label: 'Low confidence', tone: 'danger', presentation: 'stroke' }}
        statusIndicator={{ label: 'Not Matched', tone: 'danger', icon: 'xmark' }}
      />,
    );
    const row = container.querySelector('.mixed-rw-row');
    expect(row?.classList.contains('has-indicator')).toBe(true);
    expect(row?.classList.contains('danger')).toBe(false);
    expect(screen.getByRole('img', { name: 'Not Matched' })).toBeTruthy();
    expect(container.querySelector('[data-confidence-stroke="danger"]')).toBeTruthy();
  });
  it('renders the accessory after the message, inside the row', () => {
    const { container } = render(
      <MixedReadWriteDataRow
        rowId="vendor"
        label="Vendor:"
        values={[{ value: 'Acme' }]}
        message={{ tone: 'warning', text: 'Choose a vendor.' }}
        accessory={<span data-testid="accessory">Don't learn match</span>}
      />,
    );
    const row = container.querySelector('.mixed-rw-row');
    const accessory = screen.getByTestId('accessory');
    expect(row?.contains(accessory)).toBe(true);
    expect(row?.lastElementChild).toBe(accessory);
    expect(row?.classList.contains('warning')).toBe(true);
  });
  it('announces an info message as a status and does not frame the row', () => {
    const { container } = render(
      <MixedReadWriteDataRow
        rowId="facility"
        label="Facility:"
        values={[{ value: 'North' }]}
        message={{ tone: 'info', text: 'Checking facility...' }}
      />,
    );
    expect(screen.getByRole('status').textContent).toContain('Checking facility...');
    const row = container.querySelector('.mixed-rw-row');
    expect(row?.classList.contains('warning')).toBe(false);
    expect(row?.classList.contains('danger')).toBe(false);
  });
  it('keeps the tone of a danger indicator when an info message is also shown', () => {
    const { container } = render(
      <MixedReadWriteDataRow
        rowId="facility"
        label="Facility:"
        values={[{ value: 'North' }]}
        indicator={{ label: 'No match', tone: 'danger' }}
        message={{ tone: 'info', text: 'Checking facility...' }}
      />,
    );
    const row = container.querySelector('.mixed-rw-row');
    expect(row?.classList.contains('danger')).toBe(true);
    expect(row?.classList.contains('info')).toBe(false);
  });
  it('gives an info-only row the default tone, never an info class', () => {
    const { container } = render(
      <MixedReadWriteDataRow
        rowId="facility"
        label="Facility:"
        values={[{ value: 'North' }]}
        message={{ tone: 'info', text: 'Checking facility...' }}
      />,
    );
    const row = container.querySelector('.mixed-rw-row');
    expect(row?.classList.contains('info')).toBe(false);
    expect(row?.classList.contains('default')).toBe(true);
  });
  it('reports host-driven search keystrokes and shows the given options without filtering them', () => {
    const onSelectSearchChange = vi.fn();
    const onValueSelect = vi.fn();
    render(
      <MixedReadWriteDataRow
        rowId="vendor"
        label="Vendor:"
        values={[
          {
            value: 'Choose vendor...',
            placeholder: true,
            selectOptions: [{ value: '10', label: 'Sysco Foods' }],
            onSelectSearchChange,
            onValueSelect,
          },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Choose Vendor' }));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zz' } });
    expect(onSelectSearchChange).toHaveBeenCalledWith('zz');
    // Server already filtered: the option stays even though "zz" does not match it locally.
    fireEvent.click(screen.getByRole('option', { name: /Sysco Foods/ }));
    expect(onValueSelect).toHaveBeenCalledWith({ value: '10', label: 'Sysco Foods' });
  });
  it('opens a host-driven select with no options and shows its status line', () => {
    render(
      <MixedReadWriteDataRow
        rowId="facility"
        label="Facility:"
        values={[
          {
            value: 'Choose facility...',
            selectOptions: [],
            onSelectSearchChange: vi.fn(),
            selectStatus: { kind: 'error', message: 'Facility search is unavailable.' },
          },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Choose Facility' }));
    expect(screen.getByRole('alert').textContent).toBe('Facility search is unavailable.');
    expect(screen.queryByText('No matching options')).toBeNull();
  });
});

describe('MixedReadWriteDataRow selected', () => {
  it('strokes the value area in the brand colour only while selected', () => {
    const { container, rerender } = render(
      <MixedReadWriteDataRow rowId="total" label="Total:" values={[{ value: '$10.00' }]} />,
    );
    const area = () => container.querySelector('.mixed-rw-input-area') as HTMLElement;
    expect(area().classList.contains('mixed-rw-selected')).toBe(false);
    expect(area().getAttribute('data-selected')).toBeNull();

    rerender(<MixedReadWriteDataRow rowId="total" label="Total:" values={[{ value: '$10.00' }]} selected />);
    expect(area().classList.contains('mixed-rw-selected')).toBe(true);
    expect(area().getAttribute('data-selected')).toBe('true');
  });
});
