/**
 * Convergence design-system tokens used across all lp-ui-components.
 * Values sourced from `design-system/tokens/convergence.tokens.json`.
 *
 * @since 0.3.0
 */

/** Typography tokens */
export const FONT_FAMILY = '"Nunito Sans", "Open Sans", Arial, sans-serif';
export const FONT_FAMILY_NUMERIC = '"Nunito Sans", Arial, sans-serif';
/** Font Awesome Classic family. Use with font-weight 900 (FONT_WEIGHT_ICON). */
export const FONT_FAMILY_ICON = '"Font Awesome 7 Pro"';
/** Design-system icon weight (Solid, 900). */
export const FONT_WEIGHT_ICON = 900;

/**
 * Design-system colour tokens as JS constants.
 * Use these in inline `style` objects where CSS `var()` is not available.
 * For CSS class-based components, prefer `var(--lp-color-*, fallback)` from tokens.css.
 *
 * @since 0.7.0
 */
export const COLOR = {
  // Brand
  primary: '#005390',
  primaryHighlight: '#d8eaf6',
  primaryHover: '#032843',

  // Text
  text: '#31374a',
  textMuted: '#525b75',
  textInverse: '#ffffff',

  // Background
  surface: '#ffffff',
  subtle: '#f8fafc',
  hover: '#f3f8fc',
  disabledBg: '#f3f5f8',

  // Border
  border: '#e3e6ed',
  borderField: '#cbd0dd',
  borderInput: '#9fa6bc',

  // Status
  danger: '#b42318',
  success: '#0f7b4f',
  warning: '#b54708',
  caution: '#f79352',

  // Input states
  inputError: '#b81800',
  inputErrorText: '#8e1300',
  inputErrorRing: '#fabcb3',
  inputSuccessRing: '#bee8b4',
  inputFocusRing: 'rgba(0, 83, 144, 0.24)',
  inputDisabledBg: '#f5f7fa',
  inputDisabledText: '#8a94ad',

  // Control (checkbox, radio, switch)
  controlSelected: '#23890b',
  controlSelectedRing: '#bee8b4',
  controlSelectedDisabled: '#90d67f',
  controlOff: '#3e465b',
  controlOffBorder: '#9fa6bc',
  controlError: '#ec1f00',

  // Status backgrounds (alert/message tints)
  infoBg: '#eef7fc',
  successBg: '#effaf5',
  warningBg: '#fff7e6',
  dangerBg: '#fff1f0',
} as const;

/**
 * Component size tier for control height.
 * - `'sm'` — 32px (compact, e.g. DataGrid cells)
 * - `'md'` — 40px (default)
 * - `'lg'` — 48px (spacious, e.g. hero forms)
 *
 * @since 0.5.0
 */
export type ComponentSize = 'sm' | 'md' | 'lg';

/**
 * Maps a ComponentSize to a CSS height string.
 * @since 0.5.0
 */
export const CONTROL_HEIGHTS: Record<ComponentSize, string> = {
  sm: '32px',
  md: '40px',
  lg: '48px',
};

/**
 * Resolves a ComponentSize (or undefined) to a CSS height string.
 * Defaults to 'md' (40px) when no size is provided.
 * @since 0.5.0
 */
export function resolveControlHeight(size?: ComponentSize): string {
  return CONTROL_HEIGHTS[size ?? 'md'];
}
