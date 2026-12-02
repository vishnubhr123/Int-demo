import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, fireEvent, waitFor } from '@testing-library/react';
import { registerDataGridElement, type LPDataGridElement } from './DataGridWebComponent';
import type { DataGridProps, LPColDef } from './types';

registerDataGridElement();

/** Generous timeout: grid creation is slow when the whole suite runs. */
const WAIT = { timeout: 10_000 };

interface Row {
  id: number;
  name: string;
}
// The element is untyped (`DataGridProps<unknown>`), the same widening the WC stories use.
const columnDefs = [
  { field: 'id', headerName: 'ID', width: 240 },
  { field: 'name', headerName: 'Name', width: 400 },
] as LPColDef<Row>[] as LPColDef<unknown>[];
const rowData = Array.from({ length: 5 }, (_, i) => ({ id: i + 1, name: `Item ${i + 1}` }));

function mount(config: Partial<DataGridProps<unknown>> = {}, attributes: Record<string, string> = {}): LPDataGridElement {
  const el = document.createElement('lp-data-grid') as LPDataGridElement;
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
  document.body.appendChild(el);
  el.config = { rowData, columnDefs, height: 300, ...config };
  return el;
}

const shadow = (el: LPDataGridElement) => el.shadowRoot!;
const scrubberOf = (el: LPDataGridElement) => shadow(el).querySelector<HTMLElement>('[role="scrollbar"]');
const containerOf = (el: LPDataGridElement) => shadow(el).querySelector<HTMLElement>('.lp-datagrid-container');

/** Fakes an overflowing native viewport inside the shadow root (jsdom has no layout). */
async function fakeOverflow(el: LPDataGridElement): Promise<HTMLElement> {
  const viewport = await waitFor(() => {
    const found = shadow(el).querySelector<HTMLElement>('.ag-body-horizontal-scroll-viewport');
    expect(found).not.toBeNull();
    return found!;
  }, WAIT);
  Object.defineProperty(viewport, 'clientWidth', { configurable: true, value: 300 });
  Object.defineProperty(viewport, 'scrollWidth', { configurable: true, value: 640 });
  return viewport;
}

/** Waits for the scrubber to connect (it ids the grid viewport), then nudges a re-measure. */
async function expectScrubber(el: LPDataGridElement, viewport: HTMLElement): Promise<HTMLElement> {
  await waitFor(() => expect(shadow(el).querySelector('.ag-grid-viewport')?.id).toBeTruthy(), WAIT);
  fireEvent.scroll(viewport);
  return waitFor(() => {
    const found = scrubberOf(el);
    expect(found).not.toBeNull();
    return found!;
  }, WAIT);
}

/** Scrolls a few times over several frames and confirms no scrubber ever appears. */
async function expectNoScrubber(el: LPDataGridElement, viewport: HTMLElement): Promise<void> {
  for (let i = 0; i < 5; i += 1) {
    fireEvent.scroll(viewport);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
  }
  expect(scrubberOf(el)).toBeNull();
  expect(containerOf(el)?.hasAttribute('data-horizontal-overflow')).toBe(false);
  expect(shadow(el).querySelector('[data-lp-scrubber-clearance]')).toBeNull();
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('<lp-data-grid> horizontal scrubber', () => {
  it('ships the scrubber CSS in the shadow root only', async () => {
    const el = mount();
    await waitFor(() => expect(containerOf(el)).not.toBeNull(), WAIT);

    const shadowCss = [...shadow(el).querySelectorAll('style')].map((style) => style.textContent).join('\n');
    expect(shadowCss).toContain('/* ─── Grid Container & Horizontal Scrubber (design-system alignment)');
    expect(shadowCss).toContain('.lp-datagrid-container .lp-datagrid-scrubber {');
    const headCss = document.getElementById('lp-datagrid-popup-styles')?.textContent ?? '';
    expect(headCss).not.toBe('');
    expect(headCss).not.toContain('lp-datagrid-scrubber');
  });

  it('renders inside the shadow root by default, controlling the grid in the same root', async () => {
    const el = mount();
    expect(el.horizontalScrubber).toBe(true);
    const viewport = await fakeOverflow(el);
    const scrubber = await expectScrubber(el, viewport);

    expect(scrubber.getAttribute('aria-label')).toBe('Scroll grid horizontally');
    expect(scrubber.parentElement).toBe(containerOf(el));
    expect(document.querySelector('[role="scrollbar"]')).toBeNull(); // not in the light DOM
    const controls = scrubber.getAttribute('aria-controls')!;
    expect(shadow(el).getElementById(controls)).toBe(shadow(el).querySelector('.ag-grid-viewport'));
    expect(containerOf(el)?.getAttribute('data-horizontal-overflow')).toBe('true');

    fireEvent.keyDown(scrubber, { key: 'End' });
    expect(viewport.scrollLeft).toBe(340);
  });

  it('honors horizontal-scrubber="false" set before the element connects', async () => {
    const el = mount({}, { 'horizontal-scrubber': 'false' });
    expect(el.horizontalScrubber).toBe(false);
    const viewport = await fakeOverflow(el);
    await expectNoScrubber(el, viewport);
  });

  it('follows horizontal-scrubber changes after the element connects', async () => {
    const el = mount();
    const viewport = await fakeOverflow(el);
    await expectScrubber(el, viewport);

    el.setAttribute('horizontal-scrubber', 'false');
    await waitFor(() => expect(scrubberOf(el)).toBeNull(), WAIT);
    expect(containerOf(el)?.hasAttribute('data-horizontal-overflow')).toBe(false);
    await expectNoScrubber(el, viewport);

    el.setAttribute('horizontal-scrubber', 'true');
    await expectScrubber(el, viewport);
  });

  it('turns off through config.horizontalScrubber and the horizontalScrubber property', async () => {
    const el = mount({ horizontalScrubber: false });
    const viewport = await fakeOverflow(el);
    await expectNoScrubber(el, viewport);

    el.horizontalScrubber = true;
    await expectScrubber(el, viewport);

    el.horizontalScrubber = false;
    expect(el.horizontalScrubber).toBe(false);
    expect(el.config.horizontalScrubber).toBe(false);
    await waitFor(() => expect(scrubberOf(el)).toBeNull(), WAIT);
    await expectNoScrubber(el, viewport);
  });

  it('keeps a config object when the attribute is set to anything but "false"', async () => {
    const text = { ariaLabel: 'Desplazar la tabla horizontalmente', ariaValueText: (p: number) => `${p} % desplazado` };
    const el = mount({ horizontalScrubber: text });
    const viewport = await fakeOverflow(el);
    await expectScrubber(el, viewport);

    el.setAttribute('horizontal-scrubber', 'true');
    expect(el.horizontalScrubber).toBe(text);
    fireEvent.scroll(viewport);
    await waitFor(() => {
      expect(scrubberOf(el)?.getAttribute('aria-label')).toBe('Desplazar la tabla horizontalmente');
      expect(scrubberOf(el)?.getAttribute('aria-valuetext')).toBe('0 % desplazado');
    }, WAIT);
  });
});
