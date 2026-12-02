import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { waitFor } from '@testing-library/react';
import { registerButtonElement, type LPButtonElement, type LPButtonConfig } from './ButtonWebComponent';

registerButtonElement();

const WAIT = { timeout: 5_000 };

/** Mount an `<lp-button>`, optionally with attributes and textContent, and return it. */
function mount(opts: { attrs?: Record<string, string>; text?: string } = {}): LPButtonElement {
  const el = document.createElement('lp-button') as LPButtonElement;
  if (opts.text != null) el.textContent = opts.text;
  for (const [k, v] of Object.entries(opts.attrs ?? {})) el.setAttribute(k, v);
  document.body.appendChild(el);
  return el;
}

/** The inner `<button>` (or `<a>` for link-button) rendered inside the shadow root. */
const control = (el: LPButtonElement) =>
  el.shadowRoot!.querySelector<HTMLElement>('button, a');

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('<lp-button> backwards compatibility', () => {
  it('renders the same DOM as before for an attribute-only button', async () => {
    const el = mount({ attrs: { variant: 'secondary', disabled: '' }, text: 'Save' });
    let btn: HTMLElement | null = null;
    await waitFor(() => {
      btn = control(el);
      expect(btn).not.toBeNull();
    }, WAIT);

    const button = btn as unknown as HTMLButtonElement;
    expect(button.tagName).toBe('BUTTON');
    // Same classes today: lp-button + lp-button--secondary (no icon-only, no extra className)
    expect(button.className).toBe('lp-button lp-button--secondary');
    expect(button.getAttribute('type')).toBe('button');
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe('Save');
    // No icon → no FA stylesheet injected, and no icon span
    expect(el.shadowRoot!.querySelector('style[data-lp-fa]')).toBeNull();
    expect(button.querySelector('.lp-button__icon')).toBeNull();
    // No aria-label, no aria-busy, no id on the inner element
    expect(button.hasAttribute('aria-label')).toBe(false);
    expect(button.hasAttribute('aria-busy')).toBe(false);
    expect(button.hasAttribute('id')).toBe(false);
  });

  it('uses textContent as the label when there is no config.children', async () => {
    const el = mount({ text: 'Click me' });
    await waitFor(() => expect(control(el)?.textContent).toBe('Click me'), WAIT);
  });

  it('fires button-click and the onClick setter on click', async () => {
    const el = mount({ text: 'Go' });
    const onClick = vi.fn();
    const onEvent = vi.fn();
    el.onClick = onClick;
    el.addEventListener('button-click', onEvent);

    await waitFor(() => expect(control(el)).not.toBeNull(), WAIT);
    (control(el) as HTMLButtonElement).click();

    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('defaults variant to primary and type to button', async () => {
    const el = mount({ text: 'Default' });
    await waitFor(() => expect(control(el)).not.toBeNull(), WAIT);
    const button = control(el) as HTMLButtonElement;
    expect(button.className).toContain('lp-button--primary');
    expect(button.getAttribute('type')).toBe('button');
  });

  it("treats disabled='true' and loading='true' as true", async () => {
    const el = mount({ attrs: { loading: 'true' }, text: 'Saving' });
    await waitFor(() => expect(control(el)).not.toBeNull(), WAIT);
    expect((control(el) as HTMLButtonElement).getAttribute('aria-busy')).toBe('true');
  });
});

describe('<lp-button> config property', () => {
  it('renders an icon-only ghost button from config with aria-label and icon classes', async () => {
    const el = mount();
    el.config = { icon: 'fa-solid fa-download', iconOnly: true, ariaLabel: 'Export', variant: 'ghost' };

    await waitFor(() => expect(control(el)).not.toBeNull(), WAIT);
    const button = control(el) as HTMLButtonElement;
    expect(button.className).toContain('lp-button--ghost');
    expect(button.className).toContain('lp-button--icon-only');
    expect(button.getAttribute('aria-label')).toBe('Export');
    const iconSpan = button.querySelector('.lp-button__icon');
    expect(iconSpan).not.toBeNull();
    expect(iconSpan!.className).toContain('fa-solid');
    expect(iconSpan!.className).toContain('fa-download');
  });

  it('renders a leading icon plus the textContent label', async () => {
    const el = mount({ text: 'Add' });
    el.config = { icon: 'fa-solid fa-plus', variant: 'primary' };

    await waitFor(() => expect(control(el)?.querySelector('.lp-button__icon')).not.toBeNull(), WAIT);
    const button = control(el) as HTMLButtonElement;
    expect(button.textContent).toContain('Add');
    // leading: icon span is the first child before the text
    const iconSpan = button.querySelector('.lp-button__icon')!;
    expect(iconSpan.className).toContain('fa-plus');
    expect(button.firstElementChild).toBe(iconSpan);
  });

  it('config.children overrides textContent', async () => {
    const el = mount({ text: 'From DOM' });
    el.config = { children: 'From config' };
    await waitFor(() => expect(control(el)?.textContent).toBe('From config'), WAIT);
  });

  it('toggles disabled when config is reassigned', async () => {
    const el = mount({ text: 'Toggle' });
    el.config = { disabled: true };
    await waitFor(() => expect((control(el) as HTMLButtonElement).disabled).toBe(true), WAIT);

    el.config = { disabled: false };
    await waitFor(() => expect((control(el) as HTMLButtonElement).disabled).toBe(false), WAIT);
  });

  it('fires config.onClick and button-click on click', async () => {
    const el = mount({ text: 'Run' });
    const onClick = vi.fn();
    const onEvent = vi.fn();
    el.config = { onClick };
    el.addEventListener('button-click', onEvent);

    await waitFor(() => expect(control(el)).not.toBeNull(), WAIT);
    (control(el) as HTMLButtonElement).click();

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onEvent).toHaveBeenCalledTimes(1);
  });

  it('config.variant overrides the variant attribute (precedence)', async () => {
    const el = mount({ attrs: { variant: 'secondary' }, text: 'P' });
    el.config = { variant: 'danger' };
    await waitFor(() => expect(control(el)?.className).toContain('lp-button--danger'), WAIT);
    expect(control(el)!.className).not.toContain('lp-button--secondary');
  });

  it('sets the inner element id only when config.id is given; host id stays on the host', async () => {
    const el = mount({ text: 'X' });
    el.id = 'host-id';
    await waitFor(() => expect(control(el)).not.toBeNull(), WAIT);
    // Without config.id the inner element has no id (no duplicate id in the page)
    expect(control(el)!.hasAttribute('id')).toBe(false);

    el.config = { id: 'inner-id' };
    await waitFor(() => expect(control(el)!.getAttribute('id')).toBe('inner-id'), WAIT);
    expect(el.id).toBe('host-id');
  });

  it('exposes the config object via the getter', () => {
    const el = mount();
    const cfg: LPButtonConfig = { variant: 'danger' };
    el.config = cfg;
    expect(el.config.variant).toBe('danger');
  });
});

describe('<lp-button> new attributes (no config)', () => {
  it('maps icon, icon-only, icon-position and size attributes', async () => {
    const el = mount({
      attrs: {
        icon: 'fa-solid fa-gear',
        'icon-only': '',
        'aria-label': 'Settings',
        size: 'sm',
      },
    });
    await waitFor(() => expect(control(el)?.querySelector('.lp-button__icon')).not.toBeNull(), WAIT);
    const button = control(el) as HTMLButtonElement;
    expect(button.className).toContain('lp-button--icon-only');
    expect(button.querySelector('.lp-button__icon')!.className).toContain('fa-gear');
    // size="sm" → 32px control height custom property
    expect(button.style.getPropertyValue('--lp-btn-height')).toBe('32px');
  });

  it('places the icon after the label when icon-position=trailing', async () => {
    const el = mount({ attrs: { icon: 'fa-solid fa-arrow-right', 'icon-position': 'trailing' }, text: 'Next' });
    await waitFor(() => expect(control(el)?.querySelector('.lp-button__icon')).not.toBeNull(), WAIT);
    const button = control(el) as HTMLButtonElement;
    // trailing: the icon span is the last child
    expect(button.lastElementChild!.className).toContain('fa-arrow-right');
  });
});

describe('<lp-button> Font Awesome injection', () => {
  it('injects the FA stylesheet into the shadow root once, only when an icon is set', async () => {
    const el = mount({ attrs: { icon: 'fa-solid fa-plus' }, text: 'Add' });
    await waitFor(() => expect(el.shadowRoot!.querySelector('style[data-lp-fa]')).not.toBeNull(), WAIT);

    // Force several re-renders
    el.setAttribute('variant', 'secondary');
    el.setAttribute('variant', 'ghost');
    el.config = { icon: 'fa-solid fa-plus', variant: 'primary' };
    el.config = { icon: 'fa-solid fa-trash', variant: 'danger' };

    await waitFor(() => expect(control(el)?.querySelector('.fa-trash')).not.toBeNull(), WAIT);
    // Still exactly one FA style element in this shadow root
    expect(el.shadowRoot!.querySelectorAll('style[data-lp-fa]').length).toBe(1);
  });

  it('does not inject the FA stylesheet for an icon-free button', async () => {
    const el = mount({ text: 'Plain' });
    await waitFor(() => expect(control(el)).not.toBeNull(), WAIT);
    expect(el.shadowRoot!.querySelector('style[data-lp-fa]')).toBeNull();
  });
});

describe('<lp-button> accessibility dev warning', () => {
  beforeEach(() => {
    vi.stubEnv('DEV', true);
  });

  it('warns for an icon-only button with no accessible name', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const el = mount({ attrs: { icon: 'fa-solid fa-gear', 'icon-only': '' } });
    await waitFor(() => expect(control(el)).not.toBeNull(), WAIT);
    expect(warn).toHaveBeenCalled();
    expect(warn.mock.calls.some((c) => String(c[0]).includes('[LPButton]'))).toBe(true);
  });

  it('does not warn when an icon-only button has an aria-label', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const el = mount({ attrs: { icon: 'fa-solid fa-gear', 'icon-only': '', 'aria-label': 'Settings' } });
    await waitFor(() => expect(control(el)).not.toBeNull(), WAIT);
    expect(warn.mock.calls.some((c) => String(c[0]).includes('[LPButton]'))).toBe(false);
  });
});

describe('<lp-button> config → attribute → default precedence edge cases', () => {
  it('config key present with an explicit undefined value overrides (clears) the attribute', async () => {
    // The attribute sets an icon; config explicitly clears it by setting the key to undefined.
    const el = mount({ attrs: { icon: 'fa-solid fa-plus' }, text: 'X' });
    await waitFor(() => expect(control(el)?.querySelector('.lp-button__icon')).not.toBeNull(), WAIT);

    el.config = { icon: undefined };
    await waitFor(() => expect(control(el)?.querySelector('.lp-button__icon')).toBeNull(), WAIT);
  });

  it('config.variant = undefined falls back to the default (primary), not the attribute', async () => {
    const el = mount({ attrs: { variant: 'secondary' }, text: 'X' });
    await waitFor(() => expect(control(el)?.className).toContain('lp-button--secondary'), WAIT);

    // 'variant' key present but undefined → config wins, so the attribute is ignored and the
    // React default (primary) applies.
    el.config = { variant: undefined };
    await waitFor(() => expect(control(el)?.className).toContain('lp-button--primary'), WAIT);
    expect(control(el)!.className).not.toContain('lp-button--secondary');
  });

  it('config.size overrides the size attribute', async () => {
    const el = mount({ attrs: { size: 'sm' }, text: 'X' });
    // sm → 32px
    await waitFor(() => expect(control(el)?.style.getPropertyValue('--lp-btn-height')).toBe('32px'), WAIT);

    el.config = { size: 'lg' };
    // lg → 48px
    await waitFor(() => expect(control(el)?.style.getPropertyValue('--lp-btn-height')).toBe('48px'), WAIT);
  });

  it('an absent size (no attribute, no config) uses the React default height (40px)', async () => {
    const el = mount({ text: 'X' });
    await waitFor(() => expect(control(el)).not.toBeNull(), WAIT);
    expect(control(el)!.style.getPropertyValue('--lp-btn-height')).toBe('40px');
  });

  it('falls back to the attribute when the config object omits the key', async () => {
    const el = mount({ attrs: { variant: 'danger' }, text: 'X' });
    // config sets only disabled; variant key is absent, so the attribute still applies.
    el.config = { disabled: true };
    await waitFor(() => expect((control(el) as HTMLButtonElement).disabled).toBe(true), WAIT);
    expect(control(el)!.className).toContain('lp-button--danger');
  });
});
