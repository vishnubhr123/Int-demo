/**
 * Importance model for badges per design-system doctrine.
 *
 * - `'action-required'` – Solid fill: user should look now or act.
 * - `'info-only'` – Outlined/empty fill: informational state, no action needed.
 * - `'supplemental'` – Compact hint (icon-only badges or small metadata).
 * - `'selected-value-tag'` – Represents a selected filter/value; may be removable.
 *
 * @since 0.3.0
 */
export type TagImportance = 'action-required' | 'info-only' | 'supplemental' | 'selected-value-tag';

/**
 * Semantic tone for the badge/tag.
 *
 * @since 0.3.0
 */
export type TagTone = 'success' | 'warning' | 'danger' | 'neutral' | 'brand';

/**
 * Tag component props – fully dynamic, data-driven configuration.
 *
 * A generic pill/tag component for displaying labels with color.
 * Use for statuses, categories, names, badges, labels — anything.
 *
 * Design-system alignment:
 * - Importance model: solid fill = action-required, outlined = info-only
 * - Tooltip required for status badges (explains meaning)
 * - `data-variant` and `data-tone` attributes for generated implementations
 * - `role="status"` only for live/dynamic badges
 * - Removable variant with close button
 *
 * @see design-system/components/atoms/status-badge.yaml
 * @since 0.1.0
 */
export interface TagProps {
  /**
   * The text to display inside the tag.
   * Ignored if `children` is provided.
   * @example 'Pending', 'Ready for Assignment', 'John Doe', 'Frontend'
   */
  label?: string;

  /**
   * Custom content inside the tag. Overrides `label`.
   * Accepts any React node — text, icons, HTML, other components.
   *
   * @example
   * ```tsx
   * <Tag color="#16a34a">
   *   <CheckIcon /> Approved
   * </Tag>
   * ```
   */
  children?: React.ReactNode;

  /**
   * Tag color – used for border and text (outlined) or background (filled).
   * Accepts any valid CSS color value.
   * @example '#ea580c', '#1d4ed8', 'rgb(22, 163, 106)'
   */
  color: string;

  /**
   * Tag visual variant.
   * - `'outlined'` – Transparent background, colored border and text (default, info-only)
   * - `'filled'` – Colored background with white text (action-required)
   * - `'soft'` – Light tinted background with colored text
   * @default 'outlined'
   */
  variant?: 'outlined' | 'filled' | 'soft';

  /**
   * Importance model per design-system doctrine.
   * Determines the semantic meaning:
   * - `'action-required'` – User should look now or act (solid fill)
   * - `'info-only'` – Informational state (outlined/empty fill)
   * - `'supplemental'` – Compact metadata hint
   * - `'selected-value-tag'` – Removable selected value
   *
   * When set, this is rendered as `data-variant` for styling hooks.
   * If omitted, defaults to `'info-only'`.
   *
   * @default 'info-only'
   * @since 0.3.0
   */
  importance?: TagImportance;

  /**
   * Semantic tone providing domain context.
   * Rendered as `data-tone` attribute for styling hooks.
   *
   * @since 0.3.0
   */
  tone?: TagTone;

  /**
   * Tag size.
   * - `'sm'` – Compact (padding: 2px 8px, font: 12px)
   * - `'md'` – Default (padding: 4px 12px, font: 13px)
   * - `'lg'` – Large (padding: 6px 16px, font: 14px)
   * @default 'md'
   */
  size?: 'sm' | 'md' | 'lg';

  /**
   * Border radius style.
   * - `'rounded'` – Standard badge radius (6px, matches `radius.badge` token) (default)
   * - `'pill'` – Fully rounded
   * - `'square'` – No border radius
   * @default 'rounded'
   */
  shape?: 'pill' | 'rounded' | 'square';

  /**
   * Tooltip text explaining the badge meaning.
   * Per design-system doctrine, every status badge should have a tooltip.
   * Rendered as `title` attribute and connected via `aria-describedby`.
   *
   * @since 0.3.0
   */
  tooltip?: string;

  /**
   * Whether this is a live/dynamic status badge.
   * When `true`, renders with `role="status"` so screen readers
   * announce value changes. When `false` (default), no ARIA role is applied.
   *
   * @default false
   * @since 0.3.0
   */
  liveStatus?: boolean;

  /**
   * Whether the tag is removable (selected-value-tag variant).
   * When `true`, renders a close/remove button.
   *
   * @default false
   * @since 0.3.0
   */
  removable?: boolean;

  /**
   * Callback fired when the remove button is clicked.
   * Only relevant when `removable` is `true`.
   *
   * @since 0.3.0
   */
  onRemove?: () => void;

  /**
   * Optional leading icon rendered before the label text.
   * Per design-system anatomy: "Optional leading icon."
   * The icon is decorative (aria-hidden) since the label provides meaning.
   *
   * @example
   * ```tsx
   * <Tag label="Warning" color="#b54708" icon={<Icon name="triangle-exclamation" size="sm" />} />
   * ```
   * @since 0.7.0
   */
  icon?: React.ReactNode;

  /**
   * Optional click handler. Makes the tag interactive (cursor pointer).
   */
  onClick?: () => void;

  /**
   * Additional CSS class name(s).
   */
  className?: string;

  /**
   * Accessible label override. Defaults to `label` value.
   */
  ariaLabel?: string;
}

/**
 * Configuration for mapping values to Tag colors.
 * Used in the DataGrid to automatically resolve tag appearance from cell value.
 *
 * @example
 * ```ts
 * const tagConfig: TagConfig = {
 *   colorMap: {
 *     Pending: '#ea580c',
 *     'Ready for Assignment': '#1d4ed8',
 *     Draft: '#6b7280',
 *   },
 *   variant: 'outlined',
 *   defaultColor: '#9ca3af',
 * };
 * ```
 */
export interface TagConfig {
  /** Map of value → color */
  colorMap: Record<string, string>;
  /** Fallback color when value not in colorMap */
  defaultColor?: string;
  /** Variant to apply */
  variant?: 'outlined' | 'filled' | 'soft';
  /** Importance model */
  importance?: TagImportance;
  /** Semantic tone */
  tone?: TagTone;
  /** Size to apply */
  size?: 'sm' | 'md' | 'lg';
  /** Shape to apply */
  shape?: 'pill' | 'rounded' | 'square';
  /** Tooltip template — use `{value}` as placeholder for the cell value */
  tooltip?: string;
}
