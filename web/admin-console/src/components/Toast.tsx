import { useSyncExternalStore } from 'react'

type Kind = 'success' | 'error' | 'warning' | 'info'
interface Item { id: number; kind: Kind; text: string; title?: string }

let items: Item[] = []
let next = 1
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(l => l())

function push(kind: Kind, text: string, title?: string, ms = kind === 'error' ? 8000 : 4500) {
  const id = next++
  items = [...items, { id, kind, text, title }].slice(-4)
  emit()
  setTimeout(() => dismiss(id), ms)
}
function dismiss(id: number) { items = items.filter(i => i.id !== id); emit() }

/** Short messages that disappear by themselves, for "saved", "published" and similar. Errors stay longer. */
export const toast = {
  success: (text: string, title?: string) => push('success', text, title),
  error: (text: string, title?: string) => push('error', text, title),
  warning: (text: string, title?: string) => push('warning', text, title),
  info: (text: string, title?: string) => push('info', text, title),
}

export function ToastContainer() {
  const list = useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb) } }, () => items)
  if (list.length === 0) return null
  return (
    <div className="toasts" role="region" aria-live="polite" aria-label="Notifications">
      {list.map(t => (
        <div key={t.id} className={`toast ${t.kind}`} role={t.kind === 'error' ? 'alert' : 'status'}>
          <div className="msg">{t.title && <strong>{t.title}</strong>}{t.text}</div>
          <button onClick={() => dismiss(t.id)} aria-label="Dismiss">×</button>
        </div>
      ))}
    </div>
  )
}