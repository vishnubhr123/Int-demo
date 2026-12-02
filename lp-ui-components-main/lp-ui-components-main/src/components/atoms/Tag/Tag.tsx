import React, { useId } from 'react';
import type { TagProps } from './types';
import { Icon } from '../Icon';


/** Component CSS injected into the rendering root (works in both light DOM and Shadow DOM). */
const TAG_STYLES = `
.lp-tag {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: var(--lp-tag-padding, 3px 8px);
  font-size: var(--lp-tag-font-size, 12px);
  line-height: 1.2;
  min-height: var(--lp-tag-min-height, 22px);
  font-weight: 700;
  font-family: var(--lp-font-family, "Nunito Sans", "Open Sans", Arial, sans-serif);
  border-radius: var(--lp-tag-radius, 6px);
  white-space: nowrap;
  width: max-content;
  max-width: 100%;
  cursor: var(--lp-tag-cursor, default);
  box-sizing: border-box;
  transition: opacity 0.15s ease;
  background: none;
  text-decoration: none;
  outline: none;
}
.lp-tag--outlined {
  background-color: var(--lp-tag-bg, var(--lp-color-surface, #ffffff));
  color: var(--lp-tag-color);
  border: 1px solid var(--lp-tag-border, var(--lp-tag-color));
}
.lp-tag--filled {
  background-color: var(--lp-tag-bg, var(--lp-tag-color));
  color: var(--lp-tag-text, var(--lp-color-text-inverse, #ffffff));
  border: 1px solid transparent;
}
.lp-tag--soft {
  background-color: var(--lp-tag-bg);
  color: var(--lp-tag-color);
  border: 1px solid var(--lp-tag-border);
}
.lp-tag--sm {
  --lp-tag-padding: 3px 6px;
  --lp-tag-font-size: 10px;
  --lp-tag-min-height: 20px;
}
.lp-tag--md {
  --lp-tag-padding: 3px 8px;
  --lp-tag-font-size: 12px;
  --lp-tag-min-height: 22px;
}
.lp-tag--lg {
  --lp-tag-padding: 5px 12px;
  --lp-tag-font-size: 13px;
  --lp-tag-min-height: 26px;
}
.lp-tag--pill { --lp-tag-radius: 999px; }
.lp-tag--rounded { --lp-tag-radius: 6px; }
.lp-tag--square { --lp-tag-radius: 0px; }
.lp-tag--clickable { --lp-tag-cursor: pointer; }
.lp-tag--clickable:hover { opacity: 0.85; }
.lp-tag--clickable:focus-visible {
  box-shadow: 0 0 0 3px var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
  outline: none;
}
.lp-tag__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  line-height: 1;
}
.lp-tag__remove {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  padding: 0;
  margin: 0;
  margin-left: 2px;
  border: none;
  background: none;
  color: inherit;
  cursor: pointer;
  border-radius: 50%;
  font-size: 12px;
  line-height: 1;
  opacity: 0.7;
}
.lp-tag__remove:hover { opacity: 1; }
.lp-tag__remove:focus-visible {
  opacity: 1;
  box-shadow: 0 0 0 2px var(--lp-color-input-focus-ring, rgba(0, 83, 144, 0.24));
  outline: none;
}
}

/* Override Tailwind preflight border-color reset (unlayered wins over @layer) */
.lp-tag.lp-tag--outlined {
  border-color: var(--lp-tag-border, var(--lp-tag-color));
}
.lp-tag.lp-tag--filled {
  border-color: transparent;
}
.lp-tag.lp-tag--soft {
  border-color: var(--lp-tag-border);
}
`;

/**
 * Computes the CSS custom property values for the soft variant.
 * Soft = 15% opacity bg + 30% opacity border derived from the base color.
 */
function softVarStyle(color: string) {
  return {
    '--lp-tag-color': color,
    '--lp-tag-bg': `${color}15`,
    '--lp-tag-border': `${color}30`,
  } as React.CSSProperties;
}

/**
 * Tag / Badge – A generic, configurable pill/tag component.
 *
 * Design-system alignment (`status-badge.yaml`):
 * - Importance model: solid fill = action-required, outlined = info-only
 * - Tooltip on every status badge (explains meaning)
 * - `data-variant` and `data-tone` attributes for generated implementations
 * - `role="status"` only when `liveStatus` is true (dynamic badges)
 * - Removable variant with accessible close button
 * - Content-hugging `inline-flex` layout
 * - Color is never the only status indicator (label is always visible)
 *
 * Styling is CSS-class-based. Override via `className`:
 * ```css
 * .my-tag { --lp-tag-color: red; padding: 10px 20px; }
 * ```
 *
 * @example
 * ```tsx
 * <Tag label="Pending" color="#b54708" tooltip="Awaiting review" />
 * <Tag label="Approved" color="#0f7b4f" importance="info-only" tone="success" />
 * <Tag label="Exception" color="#b42318" importance="action-required" tone="danger" />
 * <Tag label="Month" color="#005390" removable onRemove={() => {}} />
 * ```
 *
 * @see design-system/components/atoms/status-badge.yaml
 * @since 0.1.0
 */
export const Tag: React.FC<TagProps> = ({
  label,
  children,
  color,
  variant = 'outlined',
  importance = 'info-only',
  tone,
  size = 'md',
  shape = 'rounded',
  tooltip,
  liveStatus = false,
  icon,
  removable = false,
  onRemove,
  onClick,
  className = '',
  ariaLabel,
}) => {
  const tooltipId = useId();
  const content = children ?? label ?? '';
  const labelText = typeof content === 'string' ? content : (label ?? '');

  // Build class list from variant/size/shape/state
  const classes = [
    'lp-tag',
    `lp-tag--${variant}`,
    `lp-tag--${size}`,
    `lp-tag--${shape}`,
    onClick ? 'lp-tag--clickable' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  // Only CSS custom properties go in style — no layout/appearance values
  let cssVars: React.CSSProperties;
  switch (variant) {
    case 'filled':
      cssVars = { '--lp-tag-color': color } as React.CSSProperties;
      break;
    case 'soft':
      cssVars = softVarStyle(color);
      break;
    case 'outlined':
    default:
      cssVars = { '--lp-tag-color': color } as React.CSSProperties;
      break;
  }

  const TagElement = onClick ? 'button' : 'span';

  return (
    <>
      <style>{TAG_STYLES}</style>
      <TagElement
        className={classes}
        style={cssVars}
        type={onClick ? 'button' : undefined}
        role={liveStatus ? 'status' : undefined}
        aria-label={ariaLabel ?? labelText}
        aria-describedby={tooltip ? tooltipId : undefined}
        data-variant={importance}
        data-tone={tone}
        title={tooltip}
        onClick={onClick}
      >
        {icon && <span aria-hidden="true" className="lp-tag__icon">{icon}</span>}
        {content}

        {removable && (
          <button
            type="button"
            className="lp-tag__remove"
            onClick={(e) => {
              e.stopPropagation();
              onRemove?.();
            }}
            aria-label={`Remove ${labelText}`}
          >
            <Icon name="xmark" size="sm" />
          </button>
        )}

        {tooltip && (
          <span id={tooltipId} role="tooltip" style={{ display: 'none' }}>
            {tooltip}
          </span>
        )}
      </TagElement>
    </>
  );
};

Tag.displayName = 'LPTag';
