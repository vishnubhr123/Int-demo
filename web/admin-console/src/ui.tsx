import { useEffect, useState, type ReactNode } from 'react'

export function Badge({ status }: { status: string }) {
  const s = status.toUpperCase()
  const cls = ['SENT', 'DEPLOYED', 'PROCESSED', 'PUBLISHED', 'ACTIVE'].includes(s) ? 'ok'
    : ['ERROR', 'FAILED'].includes(s) ? 'bad'
    : ['QUEUED', 'RETRY', 'SENDING', 'RECEIVED'].includes(s) ? 'warn' : 'muted'
  return <span className={`badge ${cls}`}>{s}</span>
}

export function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="page-head"><h2>{title}</h2><span className="grow" />{children}</div>
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <div className="overlay" onMouseDown={onClose}>
      <div className={`modal ${wide ? 'wide' : ''}`} onMouseDown={e => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="modal-head"><h3>{title}</h3><button className="icon" onClick={onClose} aria-label="Close">×</button></div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}

export function Field({ label, help, children }: { label: string; help?: string | null; children: ReactNode }) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      {children}
      {help && <span className="help">{help}</span>}
    </label>
  )
}

export function ErrorText({ error }: { error: string | null }) {
  return error ? <div className="error" role="alert">{error}</div> : null
}

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[], intervalMs?: number) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let alive = true
    fn().then(d => { if (alive) { setData(d); setError(null) } })
      .catch(e => { if (alive) setError(e.message) })
      .finally(() => { if (alive) setLoading(false) })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])
  useEffect(() => {
    if (!intervalMs) return
    const t = setInterval(() => setTick(x => x + 1), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs])
  return { data, error, loading, reload: () => setTick(x => x + 1) }
}

export const fmt = (iso?: string | null) => (iso ? new Date(iso.endsWith('Z') || iso.includes('+') ? iso : iso + 'Z').toLocaleString() : '')
