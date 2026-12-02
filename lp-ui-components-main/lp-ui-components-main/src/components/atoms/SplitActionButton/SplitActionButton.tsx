import React from 'react';
import { Button } from '../Button/Button';
import { PopoverDropdownMenu } from '../../molecules/PopoverDropdownMenu/PopoverDropdownMenu';
import type { PopoverDropdownMenuEntry } from '../../molecules/PopoverDropdownMenu/types';
import { resolveControlHeight } from '../../../tokens';
import type { SplitActionButtonProps, SplitActionEntry } from './types';

/** FA unicode for the chevron glyph, so the trigger needs no external icon font wiring. */
const CHEVRON_DOWN = '\uf078';

/**
 * Fused split-control CSS. The primary Button and the chevron trigger read as a
 * single control: the shared inner edge is squared off and the divider border is
 * collapsed so there is no gap or double border between the two segments.
 *
 * The PopoverDropdownMenu renders its own trigger button with a fixed class, so the
 * chevron chrome is targeted via the wrapper class we pass (lp-split-action__chevron)
 * rather than a class on the trigger itself.
 */
const SPLIT_ACTION_STYLES = `
.lp-split-action {
  /* Rendered as a <fieldset> for its implicit group semantics; reset the browser's
     default fieldset chrome (border, margin, padding, min-width) so it behaves as a
     plain inline-flex group. */
  display: inline-flex;
  align-items: stretch;
  position: relative;
  border: 0;
  margin: 0;
  padding: 0;
  min-inline-size: 0;
}

/* Primary segment: square off the right corners so it fuses with the chevron. */
.lp-split-action__primary.lp-button {
  border-top-right-radius: 0;
  border-bottom-right-radius: 0;
}

/* The chevron segment is the PopoverDropdownMenu wrapper. Make it sit flush with the
   primary segment (no inline-flex gap of its own). */
.lp-split-action__menu {
  display: inline-flex;
}
/* The chevron menu is non-portal, so it does not pick up the portal variant's item
   type. Match it (14px, normal at rest, bold on hover/focus) so a split-button menu
   reads the same as the row-actions and overflow menus beside it. */
.lp-split-action__menu .lp-dropdown-menu__item {
  font-size: 14px;
  font-weight: 400;
}
.lp-split-action__menu .lp-dropdown-menu__item:hover,
.lp-split-action__menu .lp-dropdown-menu__item:focus-visible {
  font-weight: 700;
}
.lp-split-action__chevron.lp-dropdown-menu {
  display: inline-flex;
}

/* Re-skin the PopoverDropdownMenu custom trigger as the chevron segment so it mirrors the
   Button variant chrome and fuses with the primary segment (square left corners,
   collapsed shared border). Height is shared via --lp-split-height. */
.lp-split-action__chevron.lp-dropdown-menu > .lp-dropdown-menu__trigger {
  box-sizing: border-box;
  height: var(--lp-split-height, var(--lp-control-height-md, 40px));
  min-height: var(--lp-split-height, var(--lp-control-height-md, 40px));
  /* Wider, square-ish chevron segment so the control reads as two distinct halves
     (matches the reference). The divider is a 1px line on the left edge; the right
     corners keep the control radius. */
  width: auto;
  min-width: 44px;
  padding: 0 14px;
  border: 1px solid transparent;
  border-left: 1px solid var(--lp-split-divider, rgba(255, 255, 255, 0.45));
  border-radius: 0;
  border-top-right-radius: var(--lp-radius, 6px);
  border-bottom-right-radius: var(--lp-radius, 6px);
  /* Pull left by 1px so the chevron's left divider sits on top of the primary's
     right border — a single crisp divider line, no doubled 2px edge on light fills. */
  margin-left: -1px;
  transition: background-color 120ms ease, border-color 120ms ease, box-shadow 120ms ease;
}
.lp-split-action__chevron.lp-dropdown-menu > .lp-dropdown-menu__trigger:hover {
  background-color: transparent;
}
.lp-split-action__chevron-trigger-content {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.lp-split-action__chevron-glyph {
  font-family: var(--lp-font-family-icon, 'Font Awesome 7 Pro');
  font-weight: var(--lp-font-weight-icon, 900);
  font-size: 10px;
  line-height: 1;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

/* Variant chrome for the chevron segment (mirrors Button). */
.lp-split-action--primary .lp-split-action__chevron.lp-dropdown-menu > .lp-dropdown-menu__trigger {
  border-color: var(--lp-color-primary, #005390);
  /* Divider on the solid blue fill: a translucent white line. */
  border-left-color: rgba(255, 255, 255, 0.45);
  color: var(--lp-color-text-inverse, #ffffff);
  background: var(--lp-color-primary, #005390);
}
.lp-split-action--primary .lp-split-action__chevron.lp-dropdown-menu > .lp-dropdown-menu__trigger:hover {
  background: var(--lp-color-primary-hover, #032843);
  border-color: var(--lp-color-primary-hover, #032843);
}
.lp-split-action--secondary .lp-split-action__chevron.lp-dropdown-menu > .lp-dropdown-menu__trigger,
.lp-split-action--link-button .lp-split-action__chevron.lp-dropdown-menu > .lp-dropdown-menu__trigger {
  border-color: var(--lp-color-primary, #005390);
  /* Light-fill variant: divider uses the variant border color so it stays visible. */
  border-left-color: var(--lp-color-primary, #005390);
  color: var(--lp-color-primary, #005390);
  background: var(--lp-color-surface, #ffffff);
}
.lp-split-action--secondary .lp-split-action__chevron.lp-dropdown-menu > .lp-dropdown-menu__trigger:hover,
.lp-split-action--link-button .lp-split-action__chevron.lp-dropdown-menu > .lp-dropdown-menu__trigger:hover {
  background: var(--lp-color-hover, #f3f8fc);
}
.lp-split-action--text .lp-split-action__chevron.lp-dropdown-menu > .lp-dropdown-menu__trigger {
  border-color: var(--lp-color-border-field, #cbd0dd);
  border-left-color: var(--lp-color-border-field, #cbd0dd);
  color: var(--lp-color-primary, #005390);
  background: var(--lp-color-surface, #ffffff);
}
.lp-split-action--text .lp-split-action__chevron.lp-dropdown-menu > .lp-dropdown-menu__trigger:hover {
  background: var(--lp-color-hover, #f3f8fc);
}
.lp-split-action--ghost .lp-split-action__chevron.lp-dropdown-menu > .lp-dropdown-menu__trigger {
  border-color: transparent;
  border-left-color: var(--lp-color-border, #e3e6ed);
  color: var(--lp-color-primary, #005390);
  background: transparent;
}
.lp-split-action--ghost .lp-split-action__chevron.lp-dropdown-menu > .lp-dropdown-menu__trigger:hover {
  background: var(--lp-color-hover, #f3f8fc);
}
.lp-split-action--danger .lp-split-action__chevron.lp-dropdown-menu > .lp-dropdown-menu__trigger {
  border-color: var(--lp-color-danger, #b42318);
  border-left-color: rgba(255, 255, 255, 0.45);
  color: var(--lp-color-text-inverse, #ffffff);
  background: var(--lp-color-danger, #b42318);
}
.lp-split-action--danger .lp-split-action__chevron.lp-dropdown-menu > .lp-dropdown-menu__trigger:hover {
  background: var(--lp-color-danger-hover, #912018);
  border-color: var(--lp-color-danger-hover, #912018);
}

/* Focus ring parity with Button. */
.lp-split-action__chevron.lp-dropdown-menu > .lp-dropdown-menu__trigger:focus-visible {
  outline: none;
  box-shadow: 0 0 0 var(--lp-focus-ring-width, 4px) var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
}

/* Disabled state: both segments read as disabled (mirrors Button disabled chrome). */
.lp-split-action--disabled .lp-split-action__chevron.lp-dropdown-menu > .lp-dropdown-menu__trigger {
  border-color: var(--lp-color-border, #e3e6ed);
  border-left-color: var(--lp-color-border-field, #cbd0dd);
  color: var(--lp-color-input-disabled-text, #8a94ad);
  background: var(--lp-color-disabled-bg, #f3f5f8);
  cursor: not-allowed;
}
`;

/** Type guard: separators carry a `type` discriminant; items do not. */
function isSeparator(entry: SplitActionEntry): entry is { type: 'separator' } {
  return 'type' in entry && entry.type === 'separator';
}

/**
 * Maps the SplitActionButton's public entry shape to the PopoverDropdownMenu entry
 * shape. Field names agree on both sides (id, label, icon, destructive, disabled;
 * separators via { type: 'separator' }), so this is a 1:1 pass-through that keeps
 * the two contracts decoupled.
 */
function toMenuEntries(entries: SplitActionEntry[]): PopoverDropdownMenuEntry[] {
  return entries.map((entry): PopoverDropdownMenuEntry => {
    if (isSeparator(entry)) {
      return { type: 'separator' };
    }
    return {
      id: entry.id,
      label: entry.label,
      icon: entry.icon,
      destructive: entry.destructive,
      disabled: entry.disabled,
    };
  });
}

/**
 * SplitActionButton — a primary action fused with a chevron menu of secondary
 * actions, at full variant/size/disabled parity with `Button`.
 *
 * Composition:
 * - Primary segment: `Button` (variant/size/icon/disabled/loading).
 * - Chevron segment: `PopoverDropdownMenu` (`triggerType: 'custom'`, non-portal) supplies
 *   the menu surface, keyboard navigation, outside-click dismissal, and focus
 *   management. The trigger is re-skinned per variant and fused with the primary
 *   segment.
 *
 * Menu items execute immediately via `onMenuSelect`; a menu choice never replaces
 * the primary action.
 *
 * @see design-system/components/molecules/split-action-button.yaml
 * @since 0.3.0
 */
export const SplitActionButton: React.FC<SplitActionButtonProps> = ({
  primaryLabel,
  menuItems,
  onPrimaryClick,
  onMenuSelect,
  primaryIcon,
  variant = 'primary',
  size,
  disabled = false,
  primaryDisabled = false,
  loading = false,
  menuAlign = 'bottom-end',
  menuAriaLabel = 'More actions',
  className = '',
  id,
}) => {
  // Whole-control disabled: both segments off, menu cannot open.
  const isDisabled = disabled || loading;
  // Primary-only disabled: the left segment is off, but the chevron/menu stay
  // operable (independent-disabled-actions pattern). `disabled`/`loading` win.
  const isPrimaryDisabled = isDisabled || primaryDisabled;
  const controlHeight = resolveControlHeight(size);

  const wrapperClasses = [
    'lp-split-action',
    `lp-split-action--${variant}`,
    isDisabled ? 'lp-split-action--disabled' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const cssVars = { '--lp-split-height': controlHeight } as React.CSSProperties;

  const handleMenuSelect = (itemId: string) => {
    if (isDisabled) return;
    onMenuSelect?.(itemId);
  };

  return (
    <>
      <style>{SPLIT_ACTION_STYLES}</style>
      <fieldset className={wrapperClasses} id={id} aria-label={menuAriaLabel} style={cssVars}>
        <Button
          className="lp-split-action__primary"
          variant={variant}
          size={size}
          icon={primaryIcon}
          disabled={isPrimaryDisabled}
          loading={loading}
          onClick={onPrimaryClick}
        >
          {primaryLabel}
        </Button>

        <span className="lp-split-action__menu">
          <PopoverDropdownMenu
            items={toMenuEntries(menuItems)}
            onSelect={handleMenuSelect}
            triggerType="custom"
            align={menuAlign}
            ariaLabel={menuAriaLabel}
            disabled={isDisabled}
            className="lp-split-action__chevron"
          >
            <span className="lp-split-action__chevron-trigger-content" aria-hidden="true">
              <span className="lp-split-action__chevron-glyph">{CHEVRON_DOWN}</span>
            </span>
          </PopoverDropdownMenu>
        </span>
      </fieldset>
    </>
  );
};

SplitActionButton.displayName = 'LPSplitActionButton';
