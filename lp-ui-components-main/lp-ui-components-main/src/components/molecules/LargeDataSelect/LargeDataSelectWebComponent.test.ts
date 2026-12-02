import { describe, it, expect, vi, afterEach } from 'vitest';
import { waitFor } from '@testing-library/react';
import {
  registerLargeDataSelectElement,
  LPLargeDataSelectElement,
  type LPLargeDataSelectConfig,
} from './LargeDataSelectWebComponent';
import type { LargeDataSelectOption } from './types';

registerLargeDataSelectElement();

const WAIT = { timeout: 5_000 };

const OPTIONS: LargeDataSelectOption[] = [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Bravo' },
  { value: 'c', label: 'Charlie', disabled: true },
];

/** Mount an `<lp-large-data-select>` with optional attributes and return it. */
function mount(attrs: Record<string, string> = {}): LPLargeDataSelectElement {
  const el = document.createElement('lp-large-data-select') as LPLargeDataSelectElement;
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  document.body.appendChild(el);
  return el;
}

/** The trigger (combobox) button inside the shadow root. */
const trigger = (el: LPLargeDataSelectElement) =>
  el.shadowRoot!.querySelector<HTMLButtonElement>('button[role="combobox"]');

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('<lp-large-data-select> registration + rendering', () => {
  it('registers the custom element', () => {
    expect(customElements.get('lp-large-data-select')).toBe(LPLargeDataSelectElement);
  });

  it('renders the label and a combobox trigger from attributes', async () => {
    const el = mount({ label: 'Facility', mode: 'single' });
    await waitFor(() => expect(trigger(el)).not.toBeNull(), WAIT);
    expect(el.shadowRoot!.textContent).toContain('Facility');
    expect(trigger(el)!.getAttribute('aria-expanded')).toBe('false');
  });

  it('injects the Font Awesome stylesheet into the shadow root once', async () => {
    const el = mount({ label: 'Facility', mode: 'single' });
    await waitFor(() => expect(trigger(el)).not.toBeNull(), WAIT);
    expect(el.shadowRoot!.querySelectorAll('style[data-lp-fa]')).toHaveLength(1);
  });
});

describe('<lp-large-data-select> config + events', () => {
  it('renders options from config and opens when state=open', async () => {
    const el = mount({ label: 'Facility', mode: 'single' });
    el.config = { options: OPTIONS, state: 'open', includeSearch: false };
    await waitFor(() => expect(el.shadowRoot!.querySelector('[role="listbox"]')).not.toBeNull(), WAIT);
    expect(el.shadowRoot!.querySelectorAll('[role="option"]')).toHaveLength(OPTIONS.length);
  });

  it('emits a composed open-change event and calls config.onOpenChange on trigger click', async () => {
    const el = mount({ label: 'Facility', mode: 'single' });
    const onOpenChange = vi.fn();
    const onEvent = vi.fn();
    el.config = { options: OPTIONS, onOpenChange };
    el.addEventListener('open-change', onEvent);

    await waitFor(() => expect(trigger(el)).not.toBeNull(), WAIT);
    trigger(el)!.click();

    expect(onOpenChange).toHaveBeenCalledWith(true);
    expect(onEvent).toHaveBeenCalledTimes(1);
    const evt = onEvent.mock.calls[0][0] as CustomEvent<{ open: boolean }>;
    expect(evt.detail.open).toBe(true);
    expect(evt.bubbles).toBe(true);
    expect(evt.composed).toBe(true);
  });

  it('emits option-select with the chosen option (multi stays open)', async () => {
    const el = mount({ label: 'Facility', mode: 'multi' });
    const onEvent = vi.fn();
    el.addEventListener('option-select', onEvent as EventListener);
    el.config = { options: OPTIONS, state: 'open' };

    let option: HTMLElement | null = null;
    await waitFor(() => {
      option = Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('[role="option"]')).find(
        (n) => n.textContent?.includes('Alpha'),
      ) as HTMLElement;
      expect(option).toBeTruthy();
    }, WAIT);
    option!.click();

    expect(onEvent).toHaveBeenCalledTimes(1);
    const evt = onEvent.mock.calls[0][0] as CustomEvent<{ option: LargeDataSelectOption }>;
    expect(evt.detail.option.value).toBe('a');
  });

  it('config overrides the matching attribute (precedence)', async () => {
    const el = mount({ label: 'Attr Label', mode: 'single' });
    el.config = { label: 'Config Label' };
    await waitFor(() => expect(el.shadowRoot!.textContent).toContain('Config Label'), WAIT);
    expect(el.shadowRoot!.textContent).not.toContain('Attr Label');
  });

  it('renders menuStatus from config in place of the option list', async () => {
    const el = mount({ label: 'Facility', mode: 'single' });
    el.config = { options: [], state: 'open', filterOptions: false, menuStatus: { kind: 'minimum-query' } };
    await waitFor(() => {
      expect(el.shadowRoot!.textContent).toContain('Type at least 2 characters');
    }, WAIT);
    expect(el.shadowRoot!.querySelector('[role="listbox"]')).toBeNull();
  });

  it('exposes the config object via the getter', () => {
    const el = mount({ label: 'Facility', mode: 'single' });
    const cfg: LPLargeDataSelectConfig = { mode: 'multi' };
    el.config = cfg;
    expect(el.config.mode).toBe('multi');
  });

  it('the options convenience setter feeds the list', async () => {
    const el = mount({ label: 'Facility', mode: 'single' });
    el.options = OPTIONS;
    el.config = { ...el.config, state: 'open', includeSearch: false };
    await waitFor(() => expect(el.shadowRoot!.querySelectorAll('[role="option"]')).toHaveLength(3), WAIT);
  });
});
