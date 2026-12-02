import React from 'react';
import { LPWebComponentBase } from '../../LPWebComponentBase';
import { LargeDataSelect } from './LargeDataSelect';
import type {
  LargeDataSelectProps,
  LargeDataSelectOption,
  LargeDataSelectMode,
  LargeDataSelectState,
} from './types';
import { injectFA, injectFAIntoShadow } from '../../atoms/Icon/injectFA';

/**
 * Configuration object accepted by the `<lp-large-data-select>` `config` property.
 *
 * A partial {@link LargeDataSelectProps}: any prop may be supplied, and values set
 * here take precedence over the matching HTML attribute (see {@link LPLargeDataSelectElement}).
 * Complex props — `options`, `selectedValues`, `selectedOptionSnapshots`, `menuStatus`
 * and every `on*` callback — can only be provided through `config` since they are not
 * expressible as HTML attributes.
 *
 * @since 0.6.0
 */
export type LPLargeDataSelectConfig = Partial<LargeDataSelectProps>;

/**
 * `<lp-large-data-select>` – Web Component wrapper for {@link LargeDataSelect}.
 *
 * The React component is fully controlled; the wrapper preserves that contract.
 * It emits a composed CustomEvent for every interaction and re-renders only when
 * the consumer assigns new state through `config`.
 *
 * ## Plain HTML attributes (primitive props only)
 *
 * | Attribute                      | Maps to                     | Notes                                      |
 * |--------------------------------|-----------------------------|--------------------------------------------|
 * | `label`                        | `label`                     | Required visible label                     |
 * | `mode`                         | `mode`                      | `single` / `multi`                         |
 * | `count-action`                 | `countAction`               | `clear` (default) / `reset`                |
 * | `count-action-label`           | `countActionLabel`          |                                            |
 * | `placeholder`                  | `placeholder`               |                                            |
 * | `state`                        | `state`                     | `open` opens the menu                      |
 * | `search-value`                 | `searchValue`               | Controlled search query                    |
 * | `search-placeholder`           | `searchPlaceholder`         |                                            |
 * | `include-search`               | `includeSearch`             | boolean attribute                          |
 * | `include-select-all`           | `includeSelectAll`          | boolean attribute                          |
 * | `show-footer`                  | `showFooter`                | boolean attribute                          |
 * | `compact-list`                 | `compactList`               | boolean attribute                          |
 * | `filter-options`               | `filterOptions`             | boolean attribute                          |
 * | `clear-label`                  | `clearLabel`                |                                            |
 * | `done-label`                   | `doneLabel`                 |                                            |
 * | `disabled`                     | `disabled`                  | boolean attribute                          |
 * | `class-name`                   | `className`                 |                                            |
 * | `fit-to-container`             | `fitToContainer`            | boolean attribute                          |
 * | `menu-width`                   | `menuWidth`                 |                                            |
 * | `preferred-options-max-height` | `preferredOptionsMaxHeight` | number                                     |
 * | `aria-described-by`            | `ariaDescribedBy`           |                                            |
 *
 * ## JS `config` property
 *
 * Assign a {@link LPLargeDataSelectConfig}. Assigning a new object replaces the
 * previous config (no deep merge). `config` values override the matching attribute.
 *
 * ## Events (all bubble + composed)
 *
 * | Event                 | `detail`                                             |
 * |-----------------------|------------------------------------------------------|
 * | `open-change`         | `{ open: boolean }`                                  |
 * | `search-change`       | `{ value: string }`                                  |
 * | `clear-search`        | `undefined`                                          |
 * | `option-select`       | `{ option: LargeDataSelectOption }`                  |
 * | `select-all`          | `{ visibleOptions?: ...[]; nextSelected?: boolean }` |
 * | `count-action`        | `undefined`                                          |
 * | `clear-selection`     | `undefined`                                          |
 * | `done`                | `undefined`                                          |
 *
 * @example
 * ```html
 * <lp-large-data-select label="Facility" mode="multi"></lp-large-data-select>
 * <script>
 *   const el = document.querySelector('lp-large-data-select');
 *   let state = { open: false, search: '', selected: [] };
 *   el.config = { options: [{ value: 'a', label: 'Alpha' }] };
 *   el.addEventListener('open-change', (e) => {
 *     state.open = e.detail.open;
 *     el.config = { state: state.open ? 'open' : 'default' };
 *   });
 * </script>
 * ```
 *
 * @since 0.6.0
 */
export class LPLargeDataSelectElement extends LPWebComponentBase {
  private _config: LPLargeDataSelectConfig = {};
  /** True once the Font Awesome stylesheet has been injected into this shadow root. */
  private _faInjected = false;

  // Block container so the trigger + menu size naturally to the host width.
  protected get _containerTag(): string {
    return 'div';
  }

  static get observedAttributes() {
    return [
      'label',
      'mode',
      'count-action',
      'count-action-label',
      'static-count-badge',
      'placeholder',
      'state',
      'search-value',
      'search-placeholder',
      'include-search',
      'include-select-all',
      'show-footer',
      'compact-list',
      'filter-options',
      'clear-label',
      'done-label',
      'disabled',
      'class-name',
      'fit-to-container',
      'menu-width',
      'preferred-options-max-height',
      'aria-described-by',
    ];
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._faInjected = false;
  }

  /**
   * Full configuration (`Partial<LargeDataSelectProps>`). Triggers a re-render.
   * Assigning a new object replaces the previous config (no deep merge).
   * `config` values take precedence over the matching HTML attributes.
   */
  set config(value: LPLargeDataSelectConfig) {
    this._config = value ?? {};
    this._render();
  }

  get config(): LPLargeDataSelectConfig {
    return this._config;
  }

  /** Convenience setter for the most common complex prop. */
  set options(options: LargeDataSelectOption[]) {
    this._config = { ...this._config, options };
    this._render();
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

  /**
   * Resolve one prop with `config → attribute → default` precedence.
   * When the config object carries the key its value wins (even `undefined`).
   */
  private _resolve<K extends keyof LargeDataSelectProps>(
    key: K,
    fromAttr: () => LargeDataSelectProps[K] | undefined,
    fallback?: LargeDataSelectProps[K],
  ): LargeDataSelectProps[K] | undefined {
    if (key in this._config) return this._config[key];
    return fromAttr() ?? fallback;
  }

  /** A boolean prop with config → attribute precedence (no default here). */
  private _resolveBool<K extends keyof LargeDataSelectProps>(key: K, attr: string): boolean | undefined {
    if (key in this._config) return this._config[key] as boolean | undefined;
    return this.hasAttribute(attr) ? this._boolAttr(attr) : undefined;
  }

  /** Dispatch a composed CustomEvent and invoke the matching config callback. */
  private _emit<T>(type: string, detail: T, cb?: (...args: never[]) => void, ...args: unknown[]): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
    (cb as ((...a: unknown[]) => void) | undefined)?.(...args);
  }

  protected _render() {
    if (!this._root || !this._mounted) return;
    const cfg = this._config;

    // Font Awesome is always needed — the control renders chevron / check / search icons.
    if (!this._faInjected && this.shadowRoot) {
      injectFA();
      injectFAIntoShadow(this.shadowRoot);
      this._faInjected = true;
    }

    const maxHeightAttr = this._attr('preferred-options-max-height');

    const props: LargeDataSelectProps = {
      label: this._resolve('label', () => this._attr('label'), '') as string,
      mode: this._resolve('mode', () => this._attr('mode') as LargeDataSelectMode | undefined, 'single') as
        LargeDataSelectMode,
      countAction: this._resolve(
        'countAction',
        () => this._attr('count-action') as LargeDataSelectProps['countAction'] | undefined,
      ),
      countActionLabel: this._resolve('countActionLabel', () => this._attr('count-action-label')),
      staticCountBadge: this._resolveBool('staticCountBadge', 'static-count-badge'),
      placeholder: this._resolve('placeholder', () => this._attr('placeholder')),
      options: 'options' in cfg ? (cfg.options ?? []) : [],
      selectedValues: 'selectedValues' in cfg ? cfg.selectedValues : undefined,
      selectedOptionSnapshots: 'selectedOptionSnapshots' in cfg ? cfg.selectedOptionSnapshots : undefined,
      state: this._resolve(
        'state',
        () => this._attr('state') as LargeDataSelectState | undefined,
      ),
      searchValue: this._resolve('searchValue', () => this._attr('search-value')),
      searchPlaceholder: this._resolve('searchPlaceholder', () => this._attr('search-placeholder')),
      includeSearch: this._resolveBool('includeSearch', 'include-search'),
      includeSelectAll: this._resolveBool('includeSelectAll', 'include-select-all'),
      showFooter: this._resolveBool('showFooter', 'show-footer'),
      compactList: this._resolveBool('compactList', 'compact-list'),
      filterOptions: this._resolveBool('filterOptions', 'filter-options'),
      menuStatus: 'menuStatus' in cfg ? cfg.menuStatus : undefined,
      clearLabel: this._resolve('clearLabel', () => this._attr('clear-label')),
      doneLabel: this._resolve('doneLabel', () => this._attr('done-label')),
      disabled: this._resolveBool('disabled', 'disabled'),
      className: this._resolve('className', () => this._attr('class-name')),
      fitToContainer: this._resolveBool('fitToContainer', 'fit-to-container'),
      menuWidth: this._resolve('menuWidth', () => this._attr('menu-width')),
      preferredOptionsMaxHeight: this._resolve(
        'preferredOptionsMaxHeight',
        () => (maxHeightAttr != null ? Number(maxHeightAttr) : undefined),
      ),
      ariaDescribedBy: this._resolve('ariaDescribedBy', () => this._attr('aria-described-by')),

      // Controlled callbacks — emit a composed event and invoke the config handler.
      onOpenChange: (open) => this._emit('open-change', { open }, cfg.onOpenChange, open),
      onSearchChange: (value) => this._emit('search-change', { value }, cfg.onSearchChange, value),
      onClearSearch: () => this._emit('clear-search', undefined, cfg.onClearSearch),
      onOptionSelect: (option) => this._emit('option-select', { option }, cfg.onOptionSelect, option),
      onSelectAll: (visibleOptions, nextSelected) =>
        this._emit('select-all', { visibleOptions, nextSelected }, cfg.onSelectAll, visibleOptions, nextSelected),
      onCountAction: () => this._emit('count-action', undefined, cfg.onCountAction),
      onClearSelection: () => this._emit('clear-selection', undefined, cfg.onClearSelection),
      onDone: () => this._emit('done', undefined, cfg.onDone),
    };

    this._root.render(React.createElement(LargeDataSelect, props));
  }
}

/**
 * Register the `<lp-large-data-select>` custom element.
 */
export function registerLargeDataSelectElement(tagName = 'lp-large-data-select') {
  if (!customElements.get(tagName)) {
    customElements.define(tagName, LPLargeDataSelectElement);
  }
}
