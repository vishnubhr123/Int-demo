import { describe, it, expect, afterEach, vi } from 'vitest';
import { setupFloatingFilterClear, LP_FILTER_CLEAR_CLASS } from './floatingFilterClear';

/** Builds a grid root with one floating-filter cell per colId, shaped like AG Grid's DOM. */
function buildRoot(colIds: string[], options: { readOnly?: boolean } = {}) {
  const root = document.createElement('div');
  for (const colId of colIds) {
    const cell = document.createElement('div');
    cell.className = 'ag-floating-filter';
    cell.setAttribute('col-id', colId);
    const input = document.createElement('input');
    input.type = 'text';
    input.readOnly = options.readOnly ?? false;
    const funnel = document.createElement('div');
    funnel.className = 'ag-floating-filter-button';
    cell.append(input, funnel);
    root.appendChild(cell);
  }
  document.body.appendChild(root);
  return root;
}

function parts(root: HTMLElement, colId: string) {
  const cell = root.querySelector<HTMLElement>(`[col-id="${colId}"]`)!;
  return {
    cell,
    input: cell.querySelector('input')!,
    funnel: cell.querySelector<HTMLElement>('.ag-floating-filter-button')!,
    clear: cell.querySelector<HTMLButtonElement>(`.${LP_FILTER_CLEAR_CLASS}`),
  };
}

function type(input: HTMLInputElement, value: string) {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Minimal GridApi stand-in that records listeners so tests can fire grid events. */
function fakeApi() {
  const listeners = new Map<string, (event: unknown) => void>();
  return {
    addEventListener: vi.fn((name: string, fn: (event: unknown) => void) => listeners.set(name, fn)),
    removeEventListener: vi.fn((name: string) => listeners.delete(name)),
    isDestroyed: () => false,
    setColumnFilterModel: vi.fn((_key: string, _model: unknown) => Promise.resolve()),
    onFilterChanged: vi.fn(),
    fire: (name: string, event: unknown = {}) => listeners.get(name)?.(event),
    listeners,
  };
}

describe('setupFloatingFilterClear', () => {
  let teardown: (() => void) | undefined;

  afterEach(() => {
    teardown?.();
    teardown = undefined;
    document.body.innerHTML = '';
  });

  it('should add a hidden clear button with an accessible name to each text floating filter', () => {
    // Arrange
    const root = buildRoot(['name', 'city']);

    // Act
    teardown = setupFloatingFilterClear(root);

    // Assert
    for (const colId of ['name', 'city']) {
      const { clear, funnel } = parts(root, colId);
      expect(clear).not.toBeNull();
      expect(clear!.hidden).toBe(true);
      expect(clear!.getAttribute('aria-label')).toBe('Clear column filter');
      expect(clear!.type).toBe('button');
      expect(funnel.style.display).toBe('');
    }
  });

  it('should show the clear button and hide the funnel while the input has a value', () => {
    // Arrange
    const root = buildRoot(['name']);
    teardown = setupFloatingFilterClear(root);
    const { input, clear, funnel } = parts(root, 'name');

    // Act
    type(input, 'birchw');

    // Assert
    expect(clear!.hidden).toBe(false);
    expect(funnel.style.display).toBe('none');

    // Act: deleting the text restores the funnel
    type(input, '');

    // Assert
    expect(clear!.hidden).toBe(true);
    expect(funnel.style.display).toBe('');
  });

  it('should empty the input through an input event and keep focus when clicked', () => {
    // Arrange
    const root = buildRoot(['name']);
    teardown = setupFloatingFilterClear(root);
    const { input, clear, funnel } = parts(root, 'name');
    type(input, 'birchw');
    const onInput = vi.fn();
    input.addEventListener('input', onInput);

    // Act
    clear!.click();

    // Assert
    expect(input.value).toBe('');
    expect(onInput).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(input);
    expect(clear!.hidden).toBe(true);
    expect(funnel.style.display).toBe('');
  });

  it('should skip read-only floating filters such as set filters', () => {
    // Arrange
    const root = buildRoot(['status'], { readOnly: true });

    // Act
    teardown = setupFloatingFilterClear(root);

    // Assert
    expect(parts(root, 'status').clear).toBeNull();
  });

  it('should resync when the filter model changes outside the input', () => {
    // Arrange
    const root = buildRoot(['name']);
    const api = fakeApi();
    teardown = setupFloatingFilterClear(root, api as never);
    const { input, clear } = parts(root, 'name');
    type(input, 'birchw');

    // Act: AG Grid empties the input programmatically (popup Clear, reset view)
    input.value = '';
    api.fire('filterChanged');

    // Assert
    expect(clear!.hidden).toBe(true);
  });

  it('should keep the funnel visible while that column filter popup is open', () => {
    // Arrange
    const root = buildRoot(['name', 'city']);
    const api = fakeApi();
    teardown = setupFloatingFilterClear(root, api as never);
    type(parts(root, 'name').input, 'birchw');
    type(parts(root, 'city').input, 'reno');
    const column = { getColId: () => 'name' };

    // Act
    api.fire('columnMenuVisibleChanged', { key: 'floatingFilter', visible: true, column });

    // Assert: only the column whose popup is open swaps back to the funnel
    expect(parts(root, 'name').clear!.hidden).toBe(true);
    expect(parts(root, 'name').funnel.style.display).toBe('');
    expect(parts(root, 'city').clear!.hidden).toBe(false);

    // Act: popup closes
    api.fire('columnMenuVisibleChanged', { key: 'floatingFilter', visible: false, column });

    // Assert
    expect(parts(root, 'name').clear!.hidden).toBe(false);
  });

  it('should remove buttons, restore funnels and unsubscribe on teardown', () => {
    // Arrange
    const root = buildRoot(['name']);
    const api = fakeApi();
    const dispose = setupFloatingFilterClear(root, api as never);
    type(parts(root, 'name').input, 'birchw');

    // Act
    dispose();

    // Assert
    expect(parts(root, 'name').clear).toBeNull();
    expect(parts(root, 'name').funnel.style.display).toBe('');
    expect(api.removeEventListener).toHaveBeenCalledWith('filterChanged', expect.any(Function));
    expect(api.removeEventListener).toHaveBeenCalledWith('columnMenuVisibleChanged', expect.any(Function));
  });

  it('should clear the whole column filter model through the API when cleared', async () => {
    // Arrange
    const root = buildRoot(['name']);
    const api = fakeApi();
    teardown = setupFloatingFilterClear(root, api as never);
    const { input, clear } = parts(root, 'name');
    type(input, 'birchw');

    // Act
    clear!.click();
    await Promise.resolve();

    // Assert: the model is reset to null for this column, not just the input text.
    expect(api.setColumnFilterModel).toHaveBeenCalledWith('name', null);
    expect(api.onFilterChanged).toHaveBeenCalledTimes(1);
  });

  it('should restore the funnel after a combined AND/OR filter is cleared', async () => {
    // Arrange: a two-condition (AND/OR) filter with no apply button. AG Grid keeps
    // the model until it is explicitly cleared and re-populates the floating input
    // with the combined summary whenever filterChanged fires with the model intact.
    const root = buildRoot(['name']);
    const api = fakeApi();
    // Model the grid: clearing the visible text alone does NOT clear the model, so a
    // later filterChanged re-populates the input; setColumnFilterModel(null) does.
    let modelCleared = false;
    api.setColumnFilterModel = vi.fn((_key: string, model: unknown) => {
      if (model === null) modelCleared = true;
      return Promise.resolve();
    }) as never;
    teardown = setupFloatingFilterClear(root, api as never);
    const { input, clear, funnel } = parts(root, 'name');
    type(input, 'Widget');
    // Second condition still active -> funnel hidden, clear shown.
    expect(funnel.style.display).toBe('none');

    // Act: user clicks the clear control.
    clear!.click();
    await Promise.resolve();

    // Simulate AG Grid emitting filterChanged. Before the fix the input would be
    // re-populated with the remaining summary; after the fix the model is gone.
    if (!modelCleared) input.value = 'Widget OR Gadget';
    api.fire('filterChanged');

    // Assert: the model was cleared via the API and the funnel is reachable again.
    expect(modelCleared).toBe(true);
    expect(input.value).toBe('');
    expect(clear!.hidden).toBe(true);
    expect(funnel.style.display).toBe('');
  });

  it('should be a no-op when there is no root', () => {
    // Act
    const dispose = setupFloatingFilterClear(null);

    // Assert
    expect(() => dispose()).not.toThrow();
  });
});
