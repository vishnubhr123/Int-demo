import { describe, it, expect, afterEach } from 'vitest';
import { hideSideBarButton } from './hideSideBarButton';

function buildGrid(buttonCount: number): HTMLElement {
  const root = document.createElement('div');
  const bar = document.createElement('div');
  bar.className = 'ag-side-bar';
  const strip = document.createElement('div');
  strip.className = 'ag-side-buttons';
  for (let i = 0; i < buttonCount; i += 1) {
    const button = document.createElement('div');
    button.className = 'ag-side-button';
    button.textContent = `panel-${i}`;
    strip.appendChild(button);
  }
  bar.appendChild(strip);
  root.appendChild(bar);
  document.body.appendChild(root);
  return root;
}

const buttons = (root: HTMLElement) =>
  Array.from(root.querySelectorAll<HTMLElement>('.ag-side-buttons .ag-side-button'));

describe('hideSideBarButton', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('hides only the button at the given index', () => {
    const root = buildGrid(2);
    hideSideBarButton(root, 1);
    const [columns, filters] = buttons(root);
    expect(columns.hidden).toBe(false);
    expect(filters.hidden).toBe(true);
    expect(filters.style.display).toBe('none');
  });

  it('shows the button again on cleanup', () => {
    const root = buildGrid(2);
    const cleanup = hideSideBarButton(root, 1);
    cleanup();
    expect(buttons(root).every((button) => !button.hidden && button.style.display === '')).toBe(true);
  });

  it('re-applies the rule when AG Grid rebuilds the strip', async () => {
    const root = buildGrid(2);
    hideSideBarButton(root, 1);
    const strip = root.querySelector('.ag-side-buttons') as HTMLElement;
    strip.innerHTML = '';
    for (let i = 0; i < 2; i += 1) {
      const button = document.createElement('div');
      button.className = 'ag-side-button';
      strip.appendChild(button);
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    const [columns, filters] = buttons(root);
    expect(columns.hidden).toBe(false);
    expect(filters.hidden).toBe(true);
  });

  it('is a no-op for a missing container', () => {
    expect(() => hideSideBarButton(null, 1)()).not.toThrow();
  });
});
