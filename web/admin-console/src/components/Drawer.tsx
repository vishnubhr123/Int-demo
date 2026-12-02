import { useEffect, type ReactNode } from 'react'

/** Side panel for looking at one item without leaving the list. Esc or the dark area closes it. */
export function Drawer({ title, onClose, children, actions }: { title: ReactNode; onClose: () => void; children: ReactNode; actions?: ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', h); document.body.style.overflow = prev }
  }, [onClose])
  return (
    <>
      <div className="drawer-mask" onMouseDown={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : 'Details'}>
        <div className="drawer-head"><h3>{title}</h3>{actions}<button className="icon" onClick={onClose} aria-label="Close">×</button></div>
        <div className="drawer-body">{children}</div>
      </aside>
    </>
  )
}