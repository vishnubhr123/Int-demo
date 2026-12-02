import { useState } from 'react'
import type { FieldNode } from '../api'

export function leavesOf(n: FieldNode | null): FieldNode[] {
  if (!n) return []
  if (n.kind === 'value') return [n]
  return n.children.flatMap(leavesOf)
}

function matches(n: FieldNode, f: string): boolean {
  if (!f) return true
  const hay = `${n.name} ${n.label ?? ''} ${n.path} ${n.sample ?? ''}`.toLowerCase()
  if (n.kind === 'value') return hay.includes(f)
  return hay.includes(f) || n.children.some(c => matches(c, f))
}

interface Props {
  root: FieldNode | null
  side: 'source' | 'target'
  mapped: Set<string>
  pending: string | null
  filter: string
  onPick: (path: string) => void
  onDropOn: (from: string, to: string) => void
  onFixed?: (path: string) => void
  onLayout: () => void
}

export function Tree(p: Props) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  if (!p.root) return <p className="muted pad">{p.side === 'source' ? 'Add a source sample on the Setup tab, then press "Read samples".' : 'Add a target sample or choose an X12 transaction set on the Setup tab.'}</p>
  const f = p.filter.trim().toLowerCase()

  const toggle = (path: string) => {
    setCollapsed(prev => { const n = new Set(prev); n.has(path) ? n.delete(path) : n.add(path); return n })
    setTimeout(p.onLayout, 0)
  }

  const render = (n: FieldNode, depth: number): React.ReactNode => {
    if (!matches(n, f)) return null
    if (n.kind === 'value') {
      const isMapped = p.mapped.has(n.path)
      return (
        <div key={n.path} data-path={n.path} style={{ paddingLeft: 8 + depth * 14 }}
          className={`leaf ${isMapped ? 'mapped' : ''} ${p.pending === n.path ? 'pending' : ''}`}
          draggable={p.side === 'source'}
          onDragStart={e => { e.dataTransfer.setData('text/plain', n.path); e.dataTransfer.effectAllowed = 'link' }}
          onDragOver={e => { if (p.side === 'target') { e.preventDefault(); e.currentTarget.classList.add('over') } }}
          onDragLeave={e => e.currentTarget.classList.remove('over')}
          onDrop={e => { e.preventDefault(); e.currentTarget.classList.remove('over'); if (p.side === 'target') p.onDropOn(e.dataTransfer.getData('text/plain'), n.path) }}
          onClick={() => p.onPick(n.path)}
          title={n.path}>
          <span className="lname">{n.label ?? n.name}{n.required && <b className="req"> *</b>}</span>
          {n.label && n.label !== n.name && <span className="small muted"> {n.name}</span>}
          {n.sample != null && n.sample !== '' && <span className="sample">{n.sample.length > 24 ? n.sample.slice(0, 24) + '…' : n.sample}</span>}
          {p.side === 'target' && !isMapped && p.onFixed && <button className="mini" onClick={e => { e.stopPropagation(); p.onFixed!(n.path) }} title="Fill with a fixed value">=</button>}
        </div>
      )
    }
    const open = !collapsed.has(n.path) || !!f
    return (
      <div key={n.path || n.name}>
        <div className="group" data-path={n.path} style={{ paddingLeft: 4 + depth * 14 }} onClick={() => toggle(n.path)}>
          <span className="twisty">{open ? '▾' : '▸'}</span> <strong>{n.label ?? n.name}</strong>
          {n.kind === 'array' && <span className="small muted"> (repeats)</span>}
          {n.label && n.label !== n.name && <span className="small muted"> {n.name}</span>}
        </div>
        {open && n.children.map(c => render(c, depth + 1))}
      </div>
    )
  }
  return <>{p.root.children.map(c => render(c, 0))}</>
}
