import React from 'react';
import type { ButtonProps } from './types';
import { resolveControlHeight } from '../../../tokens';


/** Component CSS injected into the rendering root (works in both light DOM and Shadow DOM). */
const BUTTON_STYLES = `
.lp-button {
  height: var(--lp-btn-height, var(--lp-control-height-md, 40px));
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border-radius: var(--lp-radius, 6px);
  padding: 0 14px;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  font-size: var(--lp-btn-font-size, 14px);
  font-weight: 700;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  box-sizing: border-box;
  outline: none;
  transition: background-color 120ms ease, border-color 120ms ease, box-shadow 120ms ease;
  text-decoration: none;
}
.lp-button--icon-only {
  width: var(--lp-btn-height, var(--lp-control-height-md, 40px));
  padding: 0;
}
.lp-button__icon {
  display: inline-flex;
  justify-content: center;
  font-size: 16px;
}

/* ─── Variants ─── */
.lp-button--primary {
  border: 1px solid var(--lp-color-primary, #005390);
  color: var(--lp-color-text-inverse, #ffffff);
  background: var(--lp-color-primary, #005390);
}
.lp-button--primary:hover:not(:disabled) {
  background: var(--lp-color-primary-hover, #032843);
  border-color: var(--lp-color-primary-hover, #032843);
}
.lp-button--secondary,
.lp-button--link-button {
  border: 1px solid var(--lp-color-primary, #005390);
  color: var(--lp-color-primary, #005390);
  background: var(--lp-color-surface, #ffffff);
}
.lp-button--secondary:hover:not(:disabled),
.lp-button--link-button:hover:not([aria-disabled="true"]) {
  background: var(--lp-color-hover, #f3f8fc);
}
.lp-button--text {
  border: 1px solid var(--lp-color-border-field, #cbd0dd);
  color: var(--lp-color-primary, #005390);
  background: var(--lp-color-surface, #ffffff);
}
.lp-button--text:hover:not(:disabled) {
  background: var(--lp-color-hover, #f3f8fc);
}
.lp-button--ghost {
  border: 1px solid transparent;
  color: var(--lp-color-primary, #005390);
  background: transparent;
}
.lp-button--ghost:hover:not(:disabled) {
  background: var(--lp-color-hover, #f3f8fc);
}
.lp-button--danger {
  border: 1px solid var(--lp-color-danger, #b42318);
  color: var(--lp-color-text-inverse, #ffffff);
  background: var(--lp-color-danger, #b42318);
}
.lp-button--danger:hover:not(:disabled) {
  background: var(--lp-color-danger-hover, #912018);
  border-color: var(--lp-color-danger-hover, #912018);
}

/* ─── Disabled ─── */
.lp-button:disabled,
.lp-button[aria-disabled="true"] {
  border: 1px solid var(--lp-color-border, #e3e6ed);
  color: var(--lp-color-input-disabled-text, #8a94ad);
  background: var(--lp-color-disabled-bg, #f3f5f8);
  cursor: not-allowed;
}

/* ─── Focus ─── */
.lp-button:focus-visible {
  border-color: var(--lp-color-primary, #005390);
  box-shadow: 0 0 0 4px var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
  outline: none;
}
.lp-button:focus:not(:focus-visible) {
  box-shadow: none;
  outline: none;
}

/* ─── Spinner ─── */
.lp-button-spinner {
  width: 12px;
  height: 12px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: lp-btn-spin 0.6s linear infinite;
}
@keyframes lp-btn-spin {
  to { transform: rotate(360deg); }
}

`;

/** Renders the inner content of a button: spinner + icon + children. */
function renderButtonContent(
  loading: boolean,
  icon: string | undefined,
  iconPosition: 'leading' | 'trailing',
  iconOnly: boolean,
  children: React.ReactNode,
): React.ReactNode {
  const iconSpan = icon ? (
    <span aria-hidden="true" className={`lp-button__icon ${icon}`} />
  ) : null;

  return (
    <>
      {loading && <span className="lp-button-spinner" aria-hidden="true" />}
      {iconPosition === 'leading' && iconSpan}
      {iconOnly ? null : children}
      {iconPosition === 'trailing' && iconSpan}
    </>
  );
}

/**
 * Button – Command button for triggering actions.
 *
 * Design-system alignment (`button.yaml`):
 * - 40px height, 6px radius, 14px horizontal padding
 * - 13px bold text, Nunito Sans
 * - Primary: blue fill, white text
 * - Secondary: white fill, blue border and text
 * - Text: white fill, subtle field border, blue text
 * - Danger: red fill, white text
 * - Link-button: anchor element with button chrome for navigation
 * - Ghost: transparent fill, no visible border, blue text, subtle hover tint
 * - Focus-visible: 4px focus ring
 * - Disabled: no opacity — uses disabled background + disabled text color
 * - Loading: preserves width, shows spinner
 *
 * Styling is CSS-class-based. Override via `className`:
 * ```css
 * .my-button { --lp-btn-height: 48px; background: hotpink; }
 * ```
 *
 * @example
 * ```tsx
 * <Button onClick={handleSave}>Save Changes</Button>
 * <Button variant="secondary" onClick={handleCancel}>Cancel</Button>
 * <Button variant="danger" onClick={handleDelete}>Delete</Button>
 * <Button variant="link-button" href="/records">Back to list</Button>
 * <Button loading>Saving...</Button>
 * ```
 *
 * @see design-system/components/atoms/button.yaml
 * @since 0.3.0
 */
export const Button: React.FC<ButtonProps> = ({
  children,
  icon,
  iconOnly = false,
  iconPosition = 'leading',
  variant = 'primary',
  type = 'button',
  disabled = false,
  loading = false,
  onClick,
  href,
  target,
  rel,
  className = '',
  id,
  ariaLabel,
  ariaExpanded,
  ariaPressed,
  size,
}) => {
  const isDisabled = disabled || loading;
  const isLink = variant === 'link-button';

  const controlHeight = resolveControlHeight(size);

  // Build class list
  const classes = ['lp-button', `lp-button--${variant}`, iconOnly ? 'lp-button--icon-only' : '', className]
    .filter(Boolean)
    .join(' ');

  // Only CSS custom properties in style
  const cssVars = {
    '--lp-btn-height': controlHeight,
    '--lp-btn-font-size': size === 'sm' ? '12px' : '14px',
  } as React.CSSProperties;

  // Compute rel for link-button with target="_blank"
  let computedRel: string | undefined;
  if (isLink) {
    computedRel = rel ?? (target === '_blank' ? 'noopener noreferrer' : undefined);
  }

  // Link-button renders as an <a> element preserving link semantics
  if (isLink) {
    return (
      <>
        <style>{BUTTON_STYLES}</style>
        {/* Design-system spec requires <a> with button styling for link-button navigation variant */}
        <a // NOSONAR - intentional anchor with button styling per design-system spec
          id={id}
          href={isDisabled ? undefined : href}
          target={target}
          rel={computedRel}
          className={classes}
          style={cssVars}
          aria-label={ariaLabel}
          aria-disabled={isDisabled || undefined}
          tabIndex={isDisabled ? -1 : undefined}
          onClick={
            isDisabled
              ? (e: React.MouseEvent) => e.preventDefault()
              : (onClick as unknown as React.MouseEventHandler<HTMLAnchorElement>)
          }
        >
          {renderButtonContent(loading, icon, iconPosition, iconOnly, children)}
        </a>
      </>
    );
  }

  return (
    <>
      <style>{BUTTON_STYLES}</style>
      <button
        id={id}
        type={type}
        className={classes}
        style={cssVars}
        disabled={isDisabled}
        onClick={onClick}
        aria-label={ariaLabel}
        aria-expanded={ariaExpanded}
        aria-pressed={ariaPressed}
        aria-busy={loading || undefined}
      >
        {renderButtonContent(loading, icon, iconPosition, iconOnly, children)}
      </button>
    </>
  );
};

Button.displayName = 'LPButton';
