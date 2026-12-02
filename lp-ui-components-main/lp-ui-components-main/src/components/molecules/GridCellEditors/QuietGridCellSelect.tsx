/**
 * QuietGridCellSelect — a visually quiet selection trigger for a grid cell, plus the single-select
 * surface an AG Grid popup editor hosts when the trigger is activated.
 *
 * - {@link QuietGridCellSelectTrigger}: the resting cell content. It reads as plain text with a
 *   chevron; hover/focus reveal a hairline outline. The application starts the AG Grid popup
 *   editor — this component never owns popup placement or writes.
 * - {@link QuietGridCellSelectEditor}: an immediate-selection single select (built on
 *   `LargeDataSelect`). Selecting an option calls `onCommit` exactly once; dismissal (Escape, Tab,
 *   outside click, AG Grid teardown) calls `onDismiss` exactly once and never commits.
 *
 * Ported from the design system (`QuietGridCellSelect`). DS class names are kept; the rules are the
 * DS stylesheet re-expressed on lp-ui-components tokens, injected inline once per document/shadow root.
 *
 * @since 0.2.32
 */
import React, {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type Ref,
} from 'react';
import { Icon } from '../../atoms/Icon';
import { LargeDataSelect } from '../LargeDataSelect';
import type {
  LargeDataSelectOption,
  LargeDataSelectProps,
  LargeDataSelectState,
} from '../LargeDataSelect/types';
import { useInjectStyles } from './useInjectStyles';

/** Public AG Grid `cellClass` hook for the full-height renderer contract. */
export const quietGridCellSelectCellClassName = 'quiet-grid-cell-select-cell';

/** Optional app-owned attention signal shown beside the current value. */
export interface QuietGridCellSelectAttention {
  /** Accessible explanation for the non-validation attention signal. */
  description: string;
}

/** Props for the quiet resting trigger rendered inside a grid cell. */
export type QuietGridCellSelectTriggerProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'children'
> & {
  /** Accessible edited-column or assignment label. */
  label: string;
  /** Current display value, including app-retained values absent from current results. */
  value?: string;
  /** Text shown when no current value exists. */
  placeholder?: string;
  /** Optional attention signal. Attention is not invalid data. */
  attention?: QuietGridCellSelectAttention;
  /** Mirrors the popup editor lifecycle for assistive technology. */
  expanded?: boolean;
};

const STYLE_ID = 'quiet-grid-cell-select';

const QUIET_GRID_CELL_SELECT_STYLES = `
.quiet-grid-cell-select-trigger {
  appearance: none;
  display: grid;
  box-sizing: border-box;
  grid-template-columns: minmax(0, 1fr) auto;
  width: 100%;
  min-width: 0;
  height: 100%;
  min-height: 0;
  align-items: center;
  gap: 4px;
  margin: 0;
  border: 1px solid transparent;
  border-radius: var(--lp-radius, 6px);
  outline: 0;
  padding: 0 8px;
  color: inherit;
  background: transparent;
  font: inherit;
  line-height: inherit;
  text-align: left;
  cursor: pointer;
}
.quiet-grid-cell-select-cell {
  display: flex;
  min-width: 0;
  min-height: 0;
  align-items: stretch;
}
.quiet-grid-cell-select-cell > * {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
}
.quiet-grid-cell-select-cell > :not(button),
.quiet-grid-cell-select-cell > :not(button) > :not(button) {
  display: flex;
  flex: 1 1 auto;
  width: 100%;
  min-width: 0;
  height: 100%;
  min-height: 0;
  align-items: stretch;
}
.quiet-grid-cell-select-trigger:not(:disabled):hover {
  border-color: var(--lp-color-border-input, #9fa6bc);
  background: var(--lp-color-surface, #ffffff);
}
.quiet-grid-cell-select-trigger:focus-visible {
  border-color: var(--lp-color-primary, #005390);
  background: var(--lp-color-surface, #ffffff);
  box-shadow: inset 0 0 0 2px var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
}
.quiet-grid-cell-select-trigger:disabled {
  color: var(--lp-color-input-disabled-text, #8a94ad);
  cursor: not-allowed;
}
.quiet-grid-cell-select-content {
  display: inline-flex;
  min-width: 0;
  align-items: center;
  gap: 4px;
}
.quiet-grid-cell-select-value {
  display: block;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.quiet-grid-cell-select-attention,
.quiet-grid-cell-select-chevron {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
}
.quiet-grid-cell-select-attention {
  color: var(--lp-color-warning, #b54708);
  font-size: 12px;
}
.quiet-grid-cell-select-chevron {
  color: var(--lp-color-primary, #005390);
  font-size: 12px;
}
.quiet-grid-cell-select-editor {
  width: min(320px, calc(100vw - 16px));
  min-width: min(250px, calc(100vw - 16px));
}
.quiet-grid-cell-select-editor.lp-large-data-select--fluid,
.quiet-grid-cell-select-editor.is-fluid {
  width: min(320px, calc(100vw - 16px));
}
.quiet-grid-cell-select-trigger .visually-hidden {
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
`;

const cx = (...values: Array<string | false | null | undefined>): string =>
  values.filter(Boolean).join(' ');

/** Assigns a node to a forwarded ref (object or callback) and an internal ref together. */
function assignRef<T>(ref: Ref<T> | undefined, node: T | null): void {
  if (typeof ref === 'function') ref(node);
  else if (ref) (ref as React.MutableRefObject<T | null>).current = node;
}

/**
 * Cell-bounded, visually quiet selection trigger. The application starts the popup editor; this
 * component never owns popup placement or writes.
 * @since 0.2.32
 */
export const QuietGridCellSelectTrigger = forwardRef<
  HTMLButtonElement,
  QuietGridCellSelectTriggerProps
>(function QuietGridCellSelectTrigger(
  {
    label,
    value,
    placeholder = 'Unassigned',
    attention,
    expanded = false,
    className,
    type = 'button',
    'aria-label': ariaLabel,
    'aria-describedby': ariaDescribedBy,
    ...buttonProps
  },
  ref,
) {
  const innerRef = useRef<HTMLButtonElement | null>(null);
  useInjectStyles(innerRef, STYLE_ID, QUIET_GRID_CELL_SELECT_STYLES);
  const setRef = useCallback(
    (node: HTMLButtonElement | null) => {
      innerRef.current = node;
      assignRef(ref, node);
    },
    [ref],
  );

  const generatedAttentionId = useId();
  const displayValue = value || placeholder;
  const describedBy =
    [ariaDescribedBy, attention ? generatedAttentionId : undefined].filter(Boolean).join(' ') ||
    undefined;

  return (
    <button
      {...buttonProps}
      ref={setRef}
      type={type}
      className={cx('quiet-grid-cell-select-trigger', className)}
      aria-label={ariaLabel ?? `${label}: ${displayValue}`}
      aria-describedby={describedBy}
      aria-haspopup="listbox"
      aria-expanded={expanded}
      data-attention={attention ? 'true' : undefined}
    >
      <span className="quiet-grid-cell-select-content">
        <span className="quiet-grid-cell-select-value" title={displayValue}>
          {displayValue}
        </span>
        {attention ? (
          <span className="quiet-grid-cell-select-attention" aria-hidden="true">
            <Icon name="triangle-exclamation" />
          </span>
        ) : null}
      </span>
      <Icon name="chevron-down" className="quiet-grid-cell-select-chevron" />
      {attention ? (
        <span className="visually-hidden" id={generatedAttentionId}>
          {attention.description}
        </span>
      ) : null}
    </button>
  );
});

QuietGridCellSelectTrigger.displayName = 'LPQuietGridCellSelectTrigger';

/** Supported open-menu states for the immediate-selection editor. */
export type QuietGridCellSelectEditorState = Extract<
  LargeDataSelectState,
  'open' | 'loading' | 'empty'
>;

/** Props for the single select hosted by an app-owned popup editor. */
export type QuietGridCellSelectEditorProps = Omit<
  LargeDataSelectProps,
  | 'mode'
  | 'state'
  | 'includeSelectAll'
  | 'showFooter'
  | 'disabled'
  | 'onOptionSelect'
  | 'onOpenChange'
> & {
  /** Keeps the menu open while representing loading or empty states. */
  state?: QuietGridCellSelectEditorState;
  /** Immediate selection boundary. Persistence and rollback remain app-owned. */
  onCommit: (option: LargeDataSelectOption) => void;
  /** Dismissal boundary for Escape, Tab, outside click, or popup teardown. */
  onDismiss?: () => void;
};

/**
 * Immediate single-select surface for an app-owned popup editor. Selection calls `onCommit` once;
 * menu dismissal never commits and reports `onDismiss` once.
 * @since 0.2.32
 */
export function QuietGridCellSelectEditor({
  state = 'open',
  className,
  onCommit,
  onDismiss,
  ...selectProps
}: QuietGridCellSelectEditorProps): React.ReactElement {
  const hostRef = useRef<HTMLDivElement>(null);
  useInjectStyles(hostRef, STYLE_ID, QUIET_GRID_CELL_SELECT_STYLES);

  const finalizedRef = useRef<'open' | 'committed' | 'dismissed'>('open');
  const mountedRef = useRef(false);

  // Always call the latest onDismiss without re-running the lifecycle effect. Updated in an
  // effect (not during render) so render stays pure.
  const onDismissRef = useRef(onDismiss);
  useEffect(() => {
    onDismissRef.current = onDismiss;
  });

  // Reports dismissal at most once, and never after a commit.
  const notifyDismiss = useCallback(() => {
    if (finalizedRef.current !== 'open') return;
    finalizedRef.current = 'dismissed';
    onDismissRef.current?.();
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      queueMicrotask(() => {
        // React Strict Mode runs mount -> cleanup -> mount synchronously in development; the
        // second mount flips mountedRef back before this microtask runs, so that probe cleanup is
        // ignored. A real popup teardown leaves mountedRef false and reports dismissal once.
        if (mountedRef.current) return;
        notifyDismiss();
      });
    };
  }, [notifyDismiss]);

  return (
    <div ref={hostRef} style={{ display: 'contents' }}>
      <LargeDataSelect
        {...selectProps}
        mode="single"
        state={state}
        includeSelectAll={false}
        showFooter={false}
        className={cx('quiet-grid-cell-select-editor', className)}
        onOptionSelect={(option) => {
          if (finalizedRef.current !== 'open') return;
          finalizedRef.current = 'committed';
          onCommit(option);
        }}
        onOpenChange={(open) => {
          if (open) return;
          notifyDismiss();
        }}
      />
    </div>
  );
}
