import React from 'react';
import { LPWebComponentBase } from '../../LPWebComponentBase';
import { Button } from './Button';
import type { ButtonProps } from './types';
import { injectFA, injectFAIntoShadow } from '../Icon/injectFA';

/**
 * Configuration object accepted by the `<lp-button>` `config` property.
 *
 * A partial {@link ButtonProps}: any prop may be supplied, and values set here
 * take precedence over the matching HTML attribute (see {@link LPButtonElement}).
 *
 * @since 0.3.0
 */
export type LPButtonConfig = Partial<ButtonProps>;

/**
 * `<lp-button>` – Web Component wrapper for the Button.
 *
 * ## Plain HTML attributes
 *
 * | Attribute       | Maps to        | Notes                                                        |
 * |-----------------|----------------|--------------------------------------------------------------|
 * | `variant`       | `variant`      | Default `primary`                                            |
 * | `type`          | `type`         | Default `button`                                             |
 * | `disabled`      | `disabled`     | true when value is `''` or `'true'`                          |
 * | `loading`       | `loading`      | true when value is `''` or `'true'`                          |
 * | `aria-label`    | `ariaLabel`    | Accessible name override                                     |
 * | `class-name`    | `className`    | Extra CSS class                                              |
 * | `href`          | `href`         | link-button variant                                          |
 * | `target`        | `target`       | link-button variant                                          |
 * | `rel`           | `rel`          | link-button variant                                          |
 * | `icon`          | `icon`         | Font Awesome class string (e.g. `fa-solid fa-plus`)          |
 * | `icon-only`     | `iconOnly`     | true when value is `''` or `'true'`                          |
 * | `icon-position` | `iconPosition` | `leading` (default) or `trailing`                            |
 * | `size`          | `size`         | `sm` / `md` / `lg`; when absent the React default applies    |
 *
 * The visible label comes from the element's `textContent` unless `config.children` is set.
 * The host element's own `id` is left on the host and is NOT copied into the shadow DOM
 * (copying it would create two elements with the same id). The inner button's id is set only
 * when `config.id` is given explicitly.
 *
 * ## JS `config` property
 *
 * Accepts a {@link LPButtonConfig} (`Partial<ButtonProps>`) and re-renders on every assignment.
 * Assigning a new object replaces the previous config (no deep merge), mirroring `<lp-data-grid>`.
 *
 * **Precedence:** `config` values override the matching attribute values. Anything not in
 * `config` falls back to the attribute, then the React default. `config.children` (a string)
 * overrides `textContent` when set. If `config.onClick` is given it is stored as the user click
 * handler — the `button-click` CustomEvent still fires on every click on top of it.
 *
 * @example
 * ```html
 * <lp-button variant="primary">Save Changes</lp-button>
 * <lp-button variant="secondary">Cancel</lp-button>
 * <lp-button variant="danger" disabled>Delete</lp-button>
 *
 * <!-- icon-only ghost button (plain HTML) -->
 * <lp-button variant="ghost" icon-only icon="fa-solid fa-download" aria-label="Export"></lp-button>
 * <!-- icon + text -->
 * <lp-button variant="primary" icon="fa-solid fa-plus">Add</lp-button>
 * ```
 *
 * @example
 * ```ts
 * // OnCare / Angular — configure via the JS `config` property.
 * // template: <lp-button #exportBtn id="facility-export-button"></lp-button>
 * exportBtnEl.config = {
 *   ariaLabel: 'Export facilities',
 *   variant: 'ghost',
 *   iconOnly: true,
 *   icon: 'fa-solid fa-download',
 *   disabled: totalResults === 0,
 *   onClick: () => exportCsv(),
 * };
 *
 * // template: <lp-button #addBtn id="facility-add-button">Add</lp-button>
 * addBtnEl.config = {
 *   variant: 'primary',
 *   icon: 'fa-solid fa-plus',
 *   onClick: () => goToAddNew(),
 * };
 * ```
 *
 * @since 0.3.0
 */
export class LPButtonElement extends LPWebComponentBase {
  private _onClick?: () => void;
  private _config: LPButtonConfig = {};
  /** True once the Font Awesome stylesheet has been injected into this shadow root. */
  private _faInjected = false;

  static get observedAttributes() {
    return [
      'variant',
      'type',
      'disabled',
      'loading',
      'aria-label',
      'class-name',
      'href',
      'target',
      'rel',
      'icon',
      'icon-only',
      'icon-position',
      'size',
    ];
  }

  /**
   * Extends the shared base teardown: a disconnected element may be reconnected
   * later with a fresh shadow root, so allow Font Awesome to be re-injected if an
   * icon is still/again present.
   */
  disconnectedCallback() {
    super.disconnectedCallback();
    this._faInjected = false;
  }

  /** Set click handler from JS. */
  set onClick(fn: () => void) {
    this._onClick = fn;
    this._render();
  }

  /**
   * Full button configuration (`Partial<ButtonProps>`). Triggers a re-render.
   * Assigning a new object replaces the previous config (no deep merge).
   * `config` values take precedence over the matching HTML attributes.
   */
  set config(value: LPButtonConfig) {
    const next = value ?? {};
    // onClick is stored in the same slot the `onClick` setter uses, so the
    // button-click event dispatch still wraps it. It is not passed straight to React.
    if ('onClick' in next) {
      this._onClick = next.onClick;
    }
    this._config = next;
    this._render();
  }

  get config(): LPButtonConfig {
    return this._config;
  }

  /**
   * Resolve one prop with `config → attribute → default` precedence.
   *
   * When the prop's key is present on the config object its value wins (even when that value is
   * `undefined`), matching the "config overrides the attribute" rule. Otherwise the attribute is
   * read through `fromAttr` and, when that yields `undefined`, the `fallback` default applies.
   */
  private _resolve<K extends keyof ButtonProps>(
    key: K,
    fromAttr: () => ButtonProps[K] | undefined,
    fallback?: ButtonProps[K],
  ): ButtonProps[K] | undefined {
    if (key in this._config) return this._config[key];
    return fromAttr() ?? fallback;
  }

  /** Read an HTML attribute as a string, or `undefined` when absent. */
  private _attr(name: string): string | undefined {
    return this.getAttribute(name) ?? undefined;
  }

  /** A boolean attribute is true only when present with value `''` or `'true'`. */
  private _boolAttr(name: string): boolean {
    const value = this.getAttribute(name);
    return value === '' || value === 'true';
  }

  protected _render() {
    if (!this._root || !this._mounted) return;

    const cfg = this._config;

    // ── Resolve every prop with config → attribute → default precedence ──
    const icon = this._resolve('icon', () => this._attr('icon'));
    const iconOnly = 'iconOnly' in cfg ? !!cfg.iconOnly : this._boolAttr('icon-only');
    const ariaLabel = this._resolve('ariaLabel', () => this._attr('aria-label'));

    const props: ButtonProps = {
      // `config.children` overrides textContent only when the key is present on config.
      children: 'children' in cfg ? cfg.children : (this.textContent ?? ''),
      icon,
      iconOnly,
      iconPosition: this._resolve(
        'iconPosition',
        () => this._attr('icon-position') as ButtonProps['iconPosition'] | undefined,
        'leading',
      ),
      size: this._resolve('size', () => this._attr('size') as ButtonProps['size'] | undefined),
      variant: this._resolve('variant', () => this._attr('variant') as ButtonProps['variant'] | undefined, 'primary'),
      type: this._resolve('type', () => this._attr('type') as ButtonProps['type'] | undefined, 'button'),
      disabled: 'disabled' in cfg ? !!cfg.disabled : this._boolAttr('disabled'),
      loading: 'loading' in cfg ? !!cfg.loading : this._boolAttr('loading'),
      ariaLabel,
      className: this._resolve('className', () => this._attr('class-name')),
      href: this._resolve('href', () => this._attr('href')),
      target: this._resolve('target', () => this._attr('target') as ButtonProps['target'] | undefined),
      rel: this._resolve('rel', () => this._attr('rel')),
      // The inner element's id is set only when config.id is given explicitly, so the host id
      // is never duplicated into the shadow DOM.
      id: 'id' in cfg ? cfg.id : undefined,
      onClick: () => {
        this.dispatchEvent(new CustomEvent('button-click', { bubbles: true, composed: true }));
        this._onClick?.();
      },
    };

    // Lazily inject the Font Awesome stylesheet into this shadow root — but only when an icon
    // is actually set. The stylesheet is large; injecting it into every `<lp-button>` on a page
    // with hundreds of plain buttons would be wasteful. Injecting on demand keeps icon-free
    // buttons byte-identical to before this change, and the dedup flag guarantees it happens at
    // most once per shadow root across re-renders and reconnects. FA rules are scoped to `.fa*`
    // selectors and do not touch `.lp-button*`, so existing button styling is unaffected.
    if (icon && !this._faInjected && this.shadowRoot) {
      injectFA(); // @font-face at document level (fonts never load from inside a shadow root)
      injectFAIntoShadow(this.shadowRoot); // class rules inside this root so the glyph renders
      this._faInjected = true;
    }

    // Development-only accessibility warning: an icon-only button with no accessible name.
    if (import.meta.env.DEV && iconOnly && !ariaLabel) {
      console.warn(
        '[LPButton] An icon-only `<lp-button>` has no accessible name. Set `aria-label` ' +
          '(attribute) or `ariaLabel` (config) so screen-reader users can identify the control.',
      );
    }

    this._root.render(React.createElement(Button, props));
  }
}

/**
 * Register the `<lp-button>` custom element.
 */
export function registerButtonElement(tagName = 'lp-button') {
  if (!customElements.get(tagName)) {
    customElements.define(tagName, LPButtonElement);
  }
}
