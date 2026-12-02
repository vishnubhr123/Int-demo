import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import {
  QuietEditableGridCell,
  QuietGridCellSelectTrigger,
  QuietGridCellSelectEditor,
  EditableGridCellSelect,
  quietGridCellSelectCellClassName,
} from './index';

afterEach(cleanup);

const OPTIONS = [
  { value: 'cs', label: 'Case' },
  { value: 'ea', label: 'Each' },
  { value: 'bx', label: 'Box' },
];

describe('QuietEditableGridCell', () => {
  it('exposes the input by its accessible label and reserves the indicator slot', () => {
    const { container } = render(<QuietEditableGridCell label="Quantity" defaultValue="4" />);
    expect(screen.getByRole('textbox', { name: 'Quantity' })).toBeDefined();
    expect(container.querySelector('.quiet-editable-grid-cell-indicator-slot')).not.toBeNull();
  });

  it('reclaims the indicator slot when reserveIndicatorSpace is false and no indicator is given', () => {
    const { container } = render(
      <QuietEditableGridCell label="Quantity" reserveIndicatorSpace={false} />,
    );
    expect(container.querySelector('.quiet-editable-grid-cell-indicator-slot')).toBeNull();
    expect(container.querySelector('.quiet-editable-grid-cell')?.getAttribute('data-indicator-space')).toBe(
      'false',
    );
  });

  it('renders an indicator as a labelled image in the leading slot', () => {
    render(
      <QuietEditableGridCell
        label="Quantity"
        indicator={{ label: 'Low confidence', tone: 'warning' }}
      />,
    );
    const mark = screen.getByRole('img', { name: 'Low confidence' });
    expect(mark.className).toContain('warning');
  });

  it('wires invalid state to aria-invalid and announces errorText through aria-describedby', () => {
    render(<QuietEditableGridCell label="Price" invalid errorText="Must be positive" />);
    const input = screen.getByRole('textbox', { name: 'Price' });
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('Must be positive');
    expect(input.getAttribute('aria-describedby')).toBe(alert.id);
  });

  it('does not render errorText unless the cell is invalid', () => {
    render(<QuietEditableGridCell label="Price" errorText="Must be positive" />);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('marks numeric, monospace, stroke and disabled variants as data attributes', () => {
    const { container } = render(
      <QuietEditableGridCell label="SKU" numeric monospace stroke="danger" disabled />,
    );
    const root = container.querySelector('.quiet-editable-grid-cell')!;
    expect(root.getAttribute('data-numeric')).toBe('true');
    expect(root.getAttribute('data-monospace')).toBe('true');
    expect(root.getAttribute('data-stroke')).toBe('danger');
    expect(root.getAttribute('data-disabled')).toBe('true');
  });

  it('keeps a visible focus treatment on stroked and invalid cells (declared after the tone rules)', () => {
    render(<QuietEditableGridCell label="Price" stroke="danger" />);
    const css = Array.from(document.querySelectorAll('style'))
      .map((node) => node.textContent ?? '')
      .join('\n');
    const toneRule = css.indexOf('.quiet-editable-grid-cell[data-stroke="danger"] .quiet-editable-grid-cell-visual');
    for (const selector of [
      '[data-stroke="warning"] .quiet-editable-grid-cell-control:focus-visible',
      '[data-stroke="danger"] .quiet-editable-grid-cell-control:focus-visible',
      '[data-invalid="true"] .quiet-editable-grid-cell-control:focus-visible',
    ]) {
      const focusRule = css.indexOf(selector);
      expect(focusRule).toBeGreaterThan(toneRule);
    }
  });
  it('selects the whole value on focus for text-like inputs but not for numeric ones', () => {
    const select = vi.spyOn(HTMLInputElement.prototype, 'select');
    const { rerender } = render(<QuietEditableGridCell label="Name" defaultValue="Gloves" />);
    fireEvent.focus(screen.getByRole('textbox', { name: 'Name' }));
    expect(select).toHaveBeenCalledTimes(1);

    select.mockClear();
    rerender(<QuietEditableGridCell label="Name" numeric defaultValue="12" />);
    fireEvent.focus(screen.getByRole('textbox', { name: 'Name' }));
    expect(select).not.toHaveBeenCalled();
    select.mockRestore();
  });

  it('forwards the ref to the native input and passes change events through', () => {
    const ref = { current: null as HTMLInputElement | null };
    const onChange = vi.fn();
    render(<QuietEditableGridCell ref={ref} label="Qty" defaultValue="1" onChange={onChange} />);
    expect(ref.current).toBeInstanceOf(HTMLInputElement);
    fireEvent.change(ref.current!, { target: { value: '2' } });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('injects its stylesheet once per document, however many cells render', () => {
    render(
      <>
        <QuietEditableGridCell label="A" />
        <QuietEditableGridCell label="B" />
        <QuietEditableGridCell label="C" />
      </>,
    );
    expect(document.head.querySelectorAll('style[data-lp-style="quiet-editable-grid-cell"]')).toHaveLength(1);
  });
});

describe('QuietGridCellSelectTrigger', () => {
  it('shows the value, falls back to the placeholder, and names itself "label: value"', () => {
    const { rerender } = render(<QuietGridCellSelectTrigger label="UOM" value="Case" />);
    expect(screen.getByRole('button', { name: 'UOM: Case' })).toBeDefined();

    rerender(<QuietGridCellSelectTrigger label="UOM" />);
    expect(screen.getByRole('button', { name: 'UOM: Unassigned' })).toBeDefined();
  });

  it('advertises a listbox popup and mirrors the expanded state', () => {
    const { rerender } = render(<QuietGridCellSelectTrigger label="UOM" value="Case" />);
    const trigger = screen.getByRole('button');
    expect(trigger.getAttribute('aria-haspopup')).toBe('listbox');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    rerender(<QuietGridCellSelectTrigger label="UOM" value="Case" expanded />);
    expect(screen.getByRole('button').getAttribute('aria-expanded')).toBe('true');
  });

  it('describes an attention signal through a hidden description (attention is not invalid data)', () => {
    render(
      <QuietGridCellSelectTrigger
        label="GL Code"
        value="6000"
        attention={{ description: 'Suggested from vendor history' }}
      />,
    );
    const trigger = screen.getByRole('button');
    expect(trigger.getAttribute('data-attention')).toBe('true');
    const describedBy = trigger.getAttribute('aria-describedby')!;
    expect(document.getElementById(describedBy)?.textContent).toBe('Suggested from vendor history');
    expect(trigger.getAttribute('aria-invalid')).toBeNull();
  });

  it('forwards the ref and click handler to the button', () => {
    const ref = { current: null as HTMLButtonElement | null };
    const onClick = vi.fn();
    render(<QuietGridCellSelectTrigger ref={ref} label="UOM" value="Case" onClick={onClick} />);
    expect(ref.current).toBeInstanceOf(HTMLButtonElement);
    fireEvent.click(ref.current!);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('exports the AG Grid cellClass hook name', () => {
    expect(quietGridCellSelectCellClassName).toBe('quiet-grid-cell-select-cell');
  });
});

describe('QuietGridCellSelectEditor', () => {
  it('commits exactly once when an option is picked, and never reports a dismissal for it', async () => {
    const onCommit = vi.fn();
    const onDismiss = vi.fn();
    const { unmount } = render(
      <QuietGridCellSelectEditor
        label="UOM"
        options={OPTIONS}
        selectedValues={['cs']}
        onCommit={onCommit}
        onDismiss={onDismiss}
      />,
    );
    fireEvent.click(screen.getByRole('option', { name: /Each/ }));
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit.mock.calls[0][0].value).toBe('ea');

    unmount();
    await Promise.resolve();
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('reports a single dismissal on teardown when nothing was committed', async () => {
    const onCommit = vi.fn();
    const onDismiss = vi.fn();
    const { unmount } = render(
      <QuietGridCellSelectEditor label="UOM" options={OPTIONS} onCommit={onCommit} onDismiss={onDismiss} />,
    );
    unmount();
    await Promise.resolve();
    await Promise.resolve();
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onCommit).not.toHaveBeenCalled();
  });
});

describe('EditableGridCellSelect', () => {
  it('stages the choice: Save stays disabled until the draft differs, then commits the draft', () => {
    const onCommit = vi.fn();
    render(
      <EditableGridCellSelect label="UOM" value="cs" options={OPTIONS} onCommit={onCommit} />,
    );
    const save = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);

    fireEvent.click(screen.getByRole('combobox'));
    fireEvent.click(screen.getByRole('option', { name: 'Each' }));
    expect(save.disabled).toBe(false);

    fireEvent.click(save);
    expect(onCommit).toHaveBeenCalledWith('ea');
  });

  it('Cancel discards the draft and notifies the host', () => {
    const onCancel = vi.fn();
    render(<EditableGridCellSelect label="UOM" value="cs" options={OPTIONS} onCancel={onCancel} />);
    fireEvent.click(screen.getByRole('combobox'));
    fireEvent.click(screen.getByRole('option', { name: 'Box' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('while saving: marks the editor busy, disables every control and relabels Save', () => {
    const { container } = render(
      <EditableGridCellSelect label="UOM" value="cs" options={OPTIONS} status="saving" />,
    );
    expect(container.querySelector('.editable-grid-cell-select')?.getAttribute('aria-busy')).toBe('true');
    expect((screen.getByRole('button', { name: 'Saving' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('on error: shows the supplied recovery text, or a safe default', () => {
    const { rerender } = render(
      <EditableGridCellSelect label="UOM" value="cs" options={OPTIONS} status="error" errorText="UOM update failed. Try again." />,
    );
    expect(screen.getByText('UOM update failed. Try again.')).toBeDefined();

    rerender(<EditableGridCellSelect label="UOM" value="cs" options={OPTIONS} status="error" />);
    expect(screen.getByText('The value could not be saved.')).toBeDefined();
  });

  it('on saved: announces a polite "Saved" confirmation', () => {
    render(<EditableGridCellSelect label="UOM" value="cs" options={OPTIONS} status="saved" />);
    expect(screen.getByRole('status').textContent).toBe('Saved');
  });

  it('resets the draft when the committed value changes', () => {
    const { rerender } = render(<EditableGridCellSelect label="UOM" value="cs" options={OPTIONS} />);
    fireEvent.click(screen.getByRole('combobox'));
    fireEvent.click(screen.getByRole('option', { name: 'Box' }));
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(false);

    rerender(<EditableGridCellSelect label="UOM" value="bx" options={OPTIONS} />);
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
