/**
 * QuietEditableGridCell — an always-visible, visually quiet native input for dense tabular
 * surfaces (AG Grid cells, line-item rows).
 *
 * At rest it reads as plain cell text: no border, transparent background. Hover reveals a
 * hairline outline, focus shows the primary ring, and `stroke` / `invalid` give a persistent
 * semantic outline. A fixed leading slot (15px) can carry a non-colour indicator (a confidence
 * mark, an attention symbol) without shifting the value when the indicator appears or goes.
 *
 * Ported from the design system (`QuietEditableGridCell`). The DS class names
 * (`quiet-editable-grid-cell*`) are kept for traceability; the rules below are the DS
 * stylesheet re-expressed on lp-ui-components tokens and injected inline (once per document or
 * shadow root) — there is no external stylesheet.
 *
 * @since 0.2.32
 */
import { forwardRef, useId, useRef, type InputHTMLAttributes, type ReactNode } from 'react';
import { useInjectStyles } from './useInjectStyles';

/** Product-neutral tones for the reserved editable-cell indicator slot. */
export type QuietEditableGridCellIndicatorTone =
  | 'neutral'
  | 'info'
  | 'success'
  | 'warning'
  | 'danger';

/** Optional non-colour indicator rendered in the fixed leading slot. */
export interface QuietEditableGridCellIndicator {
  /** Accessible label for the default image wrapper; interactive children must provide their own name. */
  label: string;
  tone?: QuietEditableGridCellIndicatorTone;
  symbol?: ReactNode;
  /** Keeps interactive child roles and pointer behaviour instead of flattening the symbol as one image. */
  preserveChildSemantics?: boolean;
}

/** Props for an always-visible, visually quiet native input inside a data-grid cell. */
export type QuietEditableGridCellProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'aria-invalid' | 'size'
> & {
  /** Accessible name for the edited column or value. */
  label: string;
  /** Optional signal shown without changing the reserved leading-slot geometry. */
  indicator?: QuietEditableGridCellIndicator;
  /** Always-visible semantic stroke; `invalid` takes precedence. Describe its meaning with aria-describedby. */
  stroke?: 'warning' | 'danger';
  /** Reserves the empty leading slot by default. False reclaims it when no indicator is supplied. */
  reserveIndicatorSpace?: boolean;
  /** Applies the invalid state and the described-by relationship to `errorText`. */
  invalid?: boolean;
  /** Visible, announced recovery text for an invalid value. */
  errorText?: string;
  /** Stable error id when a consumer must coordinate external descriptions. */
  errorId?: string;
  /** Right-aligns the value and enables tabular numerals. */
  numeric?: boolean;
  /** Uses compact monospace typography for identifiers or codes. */
  monospace?: boolean;
  /** Marks the control as an entry-row input while preserving the same recipe. */
  entry?: boolean;
  /** Selects the complete value when a text-like cell first receives focus. */
  selectValueOnFocus?: boolean;
  /** Additional class for the cell shell. */
  className?: string;
  /** Additional class for the native input. */
  inputClassName?: string;
};

const STYLE_ID = 'quiet-editable-grid-cell';

const QUIET_EDITABLE_GRID_CELL_STYLES = `
.quiet-editable-grid-cell {
  display: grid;
  box-sizing: border-box;
  grid-template-columns: 15px minmax(0, 1fr);
  grid-template-rows: minmax(var(--lp-grid-row-height, 42px), auto) auto;
  align-items: stretch;
  column-gap: 4px;
  width: 100%;
  min-width: 0;
  min-height: var(--lp-grid-row-height, 42px);
  font: inherit;
  color: inherit;
}
.quiet-editable-grid-cell .visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
.quiet-editable-grid-cell-indicator-slot {
  display: inline-flex;
  box-sizing: border-box;
  grid-column: 1;
  grid-row: 1;
  z-index: 2;
  width: 15px;
  min-width: 15px;
  height: 100%;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}
.quiet-editable-grid-cell-indicator-slot[data-preserve-child-semantics="true"] {
  pointer-events: auto;
}
.quiet-editable-grid-cell-indicator-slot[data-preserve-child-semantics="true"] .quiet-editable-grid-cell-indicator {
  width: 100%;
  height: 100%;
}
.quiet-editable-grid-cell-indicator-slot[data-preserve-child-semantics="true"] .quiet-editable-grid-cell-indicator > button,
.quiet-editable-grid-cell-indicator-slot[data-preserve-child-semantics="true"] .quiet-editable-grid-cell-indicator > a,
.quiet-editable-grid-cell-indicator-slot[data-preserve-child-semantics="true"] .quiet-editable-grid-cell-indicator > [role="button"],
.quiet-editable-grid-cell-indicator-slot[data-preserve-child-semantics="true"] .quiet-editable-grid-cell-indicator > [tabindex] {
  appearance: none;
  display: inline-flex;
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  height: 100%;
  min-height: var(--lp-grid-row-height, 42px);
  align-items: center;
  justify-content: center;
  margin: 0;
  border: 0;
  padding: 0;
  color: inherit;
  background: transparent;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.quiet-editable-grid-cell-indicator-slot[data-preserve-child-semantics="true"] .quiet-editable-grid-cell-indicator > button:focus-visible,
.quiet-editable-grid-cell-indicator-slot[data-preserve-child-semantics="true"] .quiet-editable-grid-cell-indicator > a:focus-visible,
.quiet-editable-grid-cell-indicator-slot[data-preserve-child-semantics="true"] .quiet-editable-grid-cell-indicator > [role="button"]:focus-visible,
.quiet-editable-grid-cell-indicator-slot[data-preserve-child-semantics="true"] .quiet-editable-grid-cell-indicator > [tabindex]:focus-visible {
  outline: 2px solid var(--lp-color-primary, #005390);
  outline-offset: -2px;
}
.quiet-editable-grid-cell-indicator {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--lp-color-text-muted, #525b75);
}
.quiet-editable-grid-cell-indicator.info { color: var(--lp-color-primary, #005390); }
.quiet-editable-grid-cell-indicator.success { color: var(--lp-color-success, #0f7b4f); }
.quiet-editable-grid-cell-indicator.warning { color: var(--lp-color-warning, #b54708); }
.quiet-editable-grid-cell-indicator.danger { color: var(--lp-color-danger, #b42318); }
.quiet-editable-grid-cell-indicator-dot {
  display: block;
  width: 8px;
  height: 8px;
  border-radius: var(--lp-radius-full, 9999px);
  background: currentColor;
}
.quiet-editable-grid-cell-control {
  box-sizing: border-box;
  grid-column: 2;
  grid-row: 1;
  z-index: 2;
  width: 100%;
  min-width: 0;
  height: 100%;
  min-height: var(--lp-grid-row-height, 42px);
  border: 0;
  border-radius: 0;
  outline: 0;
  padding: 0 8px;
  color: inherit;
  background: transparent;
  font: inherit;
  line-height: inherit;
}
.quiet-editable-grid-cell-hit-area {
  grid-column: 1 / -1;
  grid-row: 1;
  z-index: 1;
  min-height: var(--lp-grid-row-height, 42px);
  cursor: text;
}
.quiet-editable-grid-cell-visual {
  box-sizing: border-box;
  grid-column: 2;
  grid-row: 1;
  z-index: 1;
  margin: 4px;
  border: 1px solid transparent;
  border-radius: var(--lp-radius, 6px);
  background: transparent;
  pointer-events: none;
}
.quiet-editable-grid-cell:not([data-disabled="true"]):hover .quiet-editable-grid-cell-visual {
  border-color: var(--lp-color-border-input, #9fa6bc);
}
/* Focus (ap-prototype): a 1px brand frame only, no glow ring. The brand frame against the quiet resting state is the
   focus indicator. */
.quiet-editable-grid-cell-control:focus-visible + .quiet-editable-grid-cell-visual {
  border-color: var(--lp-color-primary, #005390);
  background: var(--lp-color-surface, #ffffff);
}
.quiet-editable-grid-cell[data-stroke="warning"] .quiet-editable-grid-cell-visual,
.quiet-editable-grid-cell[data-stroke="warning"]:hover .quiet-editable-grid-cell-visual {
  border-color: var(--lp-color-warning, #b54708);
}
.quiet-editable-grid-cell[data-stroke="danger"] .quiet-editable-grid-cell-visual,
.quiet-editable-grid-cell[data-stroke="danger"]:hover .quiet-editable-grid-cell-visual {
  border-color: var(--lp-color-danger, #b42318);
}
.quiet-editable-grid-cell[data-invalid="true"] .quiet-editable-grid-cell-visual,
.quiet-editable-grid-cell[data-invalid="true"]:hover .quiet-editable-grid-cell-visual {
  border-color: var(--lp-color-input-error, #b81800);
  background: var(--lp-color-surface, #ffffff);
}
/* Focus on a stroked or invalid cell: the tone border already uses the brand-frame slot, so focus adds a second
   1px ring of the same tone (a 2px frame). Declared after the tone rules so it wins over them. */
.quiet-editable-grid-cell[data-stroke="warning"] .quiet-editable-grid-cell-control:focus-visible + .quiet-editable-grid-cell-visual {
  box-shadow: 0 0 0 1px var(--lp-color-warning, #b54708);
}
.quiet-editable-grid-cell[data-stroke="danger"] .quiet-editable-grid-cell-control:focus-visible + .quiet-editable-grid-cell-visual {
  box-shadow: 0 0 0 1px var(--lp-color-danger, #b42318);
}
.quiet-editable-grid-cell[data-invalid="true"] .quiet-editable-grid-cell-control:focus-visible + .quiet-editable-grid-cell-visual {
  box-shadow: 0 0 0 1px var(--lp-color-input-error, #b81800);
}
.quiet-editable-grid-cell[data-numeric="true"] .quiet-editable-grid-cell-control {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.quiet-editable-grid-cell[data-monospace="true"] .quiet-editable-grid-cell-control {
  font-family: ui-monospace, "SFMono-Regular", Consolas, "Liberation Mono", monospace;
  font-size: 12px;
}
.quiet-editable-grid-cell-control:disabled {
  color: var(--lp-color-input-disabled-text, #8a94ad);
  cursor: not-allowed;
}
.quiet-editable-grid-cell[data-disabled="true"] .quiet-editable-grid-cell-hit-area {
  cursor: not-allowed;
}
.quiet-editable-grid-cell-error {
  grid-column: 2;
  margin: 4px 0 8px 12px;
  color: var(--lp-color-input-error-text, #8e1300);
  font-size: 12px;
  font-weight: 700;
  line-height: 1.49;
}
.quiet-editable-grid-cell[data-indicator-space="false"] {
  grid-template-columns: minmax(0, 1fr);
  column-gap: 0;
}
.quiet-editable-grid-cell[data-indicator-space="false"] .quiet-editable-grid-cell-control,
.quiet-editable-grid-cell[data-indicator-space="false"] .quiet-editable-grid-cell-visual,
.quiet-editable-grid-cell[data-indicator-space="false"] .quiet-editable-grid-cell-error {
  grid-column: 1;
}
`;

const cx = (...values: Array<string | false | null | undefined>): string =>
  values.filter(Boolean).join(' ');

/** A boolean data attribute: present as "true" when on, absent when off. */
const flag = (on: boolean): 'true' | undefined => (on ? 'true' : undefined);

const TEXT_LIKE_TYPES: ReadonlySet<string> = new Set(['email', 'password', 'search', 'tel', 'text', 'url']);

/** The `aria-describedby` value: the caller's ids plus the error text id while the error is shown. */
function describedByOf(ariaDescribedBy: string | undefined, showError: boolean, errorId: string): string | undefined {
  const ids = [ariaDescribedBy, showError ? errorId : undefined].filter(Boolean);
  return ids.length > 0 ? ids.join(' ') : undefined;
}

type SelectValueHandlers = Pick<
  InputHTMLAttributes<HTMLInputElement>,
  'onBlur' | 'onFocus' | 'onPointerDown' | 'onPointerUp'
>;

/**
 * Selects the whole value when the input gains focus or is first pressed, then calls the caller's own handlers.
 * A press on an already-focused input keeps its caret.
 */
function useSelectValueHandlers(
  enabled: boolean,
  { onBlur, onFocus, onPointerDown, onPointerUp }: SelectValueHandlers,
): Required<SelectValueHandlers> {
  const selectAfterPointerUp = useRef(false);
  return {
    onBlur: (event) => {
      selectAfterPointerUp.current = false;
      onBlur?.(event);
    },
    onFocus: (event) => {
      if (enabled) event.currentTarget.select();
      onFocus?.(event);
    },
    onPointerDown: (event) => {
      selectAfterPointerUp.current = enabled && document.activeElement !== event.currentTarget;
      onPointerDown?.(event);
    },
    onPointerUp: (event) => {
      if (selectAfterPointerUp.current) event.currentTarget.select();
      selectAfterPointerUp.current = false;
      onPointerUp?.(event);
    },
  };
}

/** The fixed leading slot, reserved even when empty so the value never shifts when an indicator appears. */
function IndicatorSlot({ indicator }: Readonly<{ indicator?: QuietEditableGridCellIndicator }>) {
  const preserveChildSemantics = indicator?.preserveChildSemantics === true;
  return (
    <span
      className="quiet-editable-grid-cell-indicator-slot"
      aria-hidden={indicator ? undefined : 'true'}
      data-preserve-child-semantics={flag(preserveChildSemantics)}
    >
      {indicator ? (
        <span
          className={cx('quiet-editable-grid-cell-indicator', indicator.tone ?? 'neutral')}
          role={preserveChildSemantics ? undefined : 'img'}
          aria-label={preserveChildSemantics ? undefined : indicator.label}
        >
          {indicator.symbol ?? <span className="quiet-editable-grid-cell-indicator-dot" aria-hidden="true" />}
        </span>
      ) : null}
    </span>
  );
}

/**
 * Always-open grid input with quiet rest styling and explicit interactive states.
 * @since 0.2.32
 */
export const QuietEditableGridCell = forwardRef<HTMLInputElement, QuietEditableGridCellProps>(
  function QuietEditableGridCell(
    {
      label,
      indicator,
      stroke,
      reserveIndicatorSpace = true,
      invalid = false,
      errorText,
      errorId,
      numeric = false,
      monospace = false,
      entry = false,
      selectValueOnFocus,
      className,
      inputClassName,
      'aria-describedby': ariaDescribedBy,
      onBlur,
      onFocus,
      onPointerDown,
      onPointerUp,
      type,
      ...inputProps
    },
    ref,
  ) {
    const rootRef = useRef<HTMLDivElement>(null);
    useInjectStyles(rootRef, STYLE_ID, QUIET_EDITABLE_GRID_CELL_STYLES);

    const generatedInputId = useId();
    const generatedErrorId = useId();
    const resolvedInputId = inputProps.id ?? generatedInputId;
    const resolvedErrorId = errorId ?? generatedErrorId;
    const showError = invalid && Boolean(errorText);
    const textLikeInput = !numeric && (type === undefined || TEXT_LIKE_TYPES.has(type));
    const hasIndicatorSpace = Boolean(indicator) || reserveIndicatorSpace;
    const selectHandlers = useSelectValueHandlers(selectValueOnFocus ?? textLikeInput, {
      onBlur,
      onFocus,
      onPointerDown,
      onPointerUp,
    });

    return (
      <div
        ref={rootRef}
        className={cx('quiet-editable-grid-cell', className)}
        data-invalid={flag(invalid)}
        data-numeric={flag(numeric)}
        data-monospace={flag(monospace)}
        data-entry={flag(entry)}
        data-disabled={flag(Boolean(inputProps.disabled))}
        data-stroke={stroke}
        data-indicator-space={hasIndicatorSpace ? undefined : 'false'}
      >
        <label className="quiet-editable-grid-cell-hit-area" htmlFor={resolvedInputId}>
          <span className="visually-hidden">{label}</span>
        </label>
        {hasIndicatorSpace ? <IndicatorSlot indicator={indicator} /> : null}
        <input
          {...inputProps}
          {...selectHandlers}
          id={resolvedInputId}
          ref={ref}
          type={type}
          className={cx('quiet-editable-grid-cell-control', inputClassName)}
          aria-label={inputProps['aria-label'] ?? label}
          aria-invalid={flag(invalid)}
          aria-describedby={describedByOf(ariaDescribedBy, showError, resolvedErrorId)}
        />
        <span className="quiet-editable-grid-cell-visual" aria-hidden="true" />
        {showError ? (
          <span id={resolvedErrorId} className="quiet-editable-grid-cell-error" role="alert">
            {errorText}
          </span>
        ) : null}
      </div>
    );
  },
);

QuietEditableGridCell.displayName = 'LPQuietEditableGridCell';
