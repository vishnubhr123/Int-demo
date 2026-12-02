import type { ReactNode } from 'react'

/** Status colors from the design tokens: success, danger, warning, neutral, brand. */
export const TONE = { success: '#0f7b4f', danger: '#b42318', warning: '#b54708', neutral: '#3e465b', brand: '#005390', muted: '#6b7280' }

export const STATUS_COLORS: Record<string, string> = {
  SENT: TONE.success, DEPLOYED: TONE.success, PROCESSED: TONE.success, PUBLISHED: TONE.success, ACTIVE: TONE.success, PASSED: TONE.success,
  ERROR: TONE.danger, FAILED: TONE.danger, LOCKED: TONE.danger, REJECTED: TONE.danger,
  QUEUED: TONE.warning, RETRY: TONE.warning, SENDING: TONE.warning, RECEIVED: TONE.warning, IN_REVIEW: TONE.warning,
  FILTERED: TONE.muted, UNDEPLOYED: TONE.muted, DISABLED: TONE.muted, DRAFT: TONE.muted,
}

export const STATUS_LABELS: Record<string, string> = { IN_REVIEW: 'In review', UNDEPLOYED: 'Stopped', DEPLOYED: 'Running' }

interface Props {
  label?: string
  children?: ReactNode
  color?: string
  variant?: 'outlined' | 'filled' | 'soft'
  tooltip?: string
}

/** Pill for statuses and labels. Outlined (default) means "information only"; filled means "needs action". */
export function Tag({ label, children, color = TONE.neutral, variant = 'outlined', tooltip }: Props) {
  const style: React.CSSProperties = { ['--tag' as string]: color }
  if (variant === 'soft') { style.background = color + '1f'; style.borderColor = color + '4d' }
  return <span className={`lp-tag ${variant === 'filled' ? 'filled' : ''}`} style={style} title={tooltip}>{children ?? label}</span>
}

/** Status tag with the platform's standard colors. */
export function StatusTag({ status }: { status: string }) {
  const s = status.toUpperCase()
  return <Tag label={STATUS_LABELS[s] ?? s.replace('_', ' ')} color={STATUS_COLORS[s] ?? TONE.neutral} tooltip={s} />
}
