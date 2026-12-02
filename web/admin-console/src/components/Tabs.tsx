import type { ReactNode } from 'react'
import { Icon } from './Icon'

export interface TabDef { key: string; label: string; count?: number | null }

/** Page-level section switcher with counts. Active tab: bold primary text, orange indicator, filled count. */
export function Tabs({ tabs, active, onChange, onToggleFilters, filtersOn, right }: {
  tabs: TabDef[]; active: string; onChange: (k: string) => void; onToggleFilters?: () => void; filtersOn?: boolean; right?: ReactNode
}) {
  return (
    <div className="ptabs" role="tablist">
      {tabs.map((t, i) => (
        <span key={t.key} className="ptab-wrap">
          <button role="tab" aria-selected={active === t.key} className={`ptab ${active === t.key ? 'active' : ''}`} onClick={() => onChange(t.key)}>
            {t.label}{t.count != null && <span className="count">{t.count}</span>}
          </button>
          {i === 0 && onToggleFilters && (
            <button className={`funnel ${filtersOn ? 'on' : ''}`} onClick={onToggleFilters} aria-pressed={!!filtersOn} aria-label="Show or hide column filters" title="Column filters"><Icon name="filter" size={17} /></button>
          )}
        </span>
      ))}
      <span className="grow" />
      {right}
    </div>
  )
}