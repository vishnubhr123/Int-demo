import { useState } from 'react'
import { api } from '../api'
import { Badge, ErrorText, Field, fmt, useAsync } from '../ui'

interface DebugStep {
  id: string; name: string; kind: string; destination?: string | null; status: string; message: string
  channelMap: Record<string, string>; sourceMap: Record<string, string>; logs: string[]; error?: string | null; millis: number
}
interface DebugResult { status: string; error?: string | null; steps: DebugStep[]; deliveries: { destination: string; status: string; payload: string; sent?: string | null }[] }
interface StoredMsg { id: string; receivedAt: string; status: string }

const STEP_BADGE: Record<string, string> = { ok: 'PROCESSED', filtered: 'FILTERED', error: 'ERROR' }

function MapView({ map }: { map: Record<string, string> }) {
  const keys = Object.keys(map)
  return keys.length === 0 ? <div className="small muted">Empty</div> : <pre className="log">{keys.map(k => `${k} = ${map[k]}`).join('\n')}</pre>
}

/** Runs one message through the saved channel step by step. Nothing is stored and nothing is delivered. */
export function ChannelDebugger({ channelId, dirty }: { channelId: string; dirty: boolean }) {
  const stored = useAsync(() => api<{ items: StoredMsg[] }>(`/api/messages?channelId=${channelId}&limit=20`), [channelId])
  const [text, setText] = useState('')
  const [map, setMap] = useState('{}')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<DebugResult | null>(null)
  const [selected, setSelected] = useState(0)

  async function load(id: string) {
    if (!id) return
    setError(null)
    try {
      const d = await api<{ message: { sourceMap?: string }; raw?: string }>(`/api/messages/${id}`)
      setText(d.raw ?? '')
      setMap(d.message.sourceMap && d.message.sourceMap.trim() ? d.message.sourceMap : '{}')
    } catch (e) { setError((e as Error).message) }
  }

  async function run() {
    setError(null)
    let sourceMap: Record<string, string> = {}
    try { sourceMap = map.trim() ? JSON.parse(map) : {} } catch { setError('The source map must be valid JSON, for example {"filename":"a.edi"}.'); return }
    setBusy(true)
    try {
      const r = await api<DebugResult>(`/api/channels/${channelId}/debug`, { body: { message: text, sourceMap } })
      setResult(r)
      const firstProblem = r.steps.findIndex(s => s.status !== 'ok')
      setSelected(firstProblem >= 0 ? firstProblem : r.steps.length - 1)
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  const step = result?.steps[selected]
  return (
    <div className="stack" data-testid="debugger">
      <div className="small muted">Runs a message through the saved channel one step at a time. It is not stored and no destination is called; scripts run with the same limits as in production.{dirty ? ' You have unsaved changes: the debugger uses the saved channel.' : ''}</div>
      <ErrorText error={error ?? stored.error} />
      <div className="debug-grid">
        <div className="stack">
          <Field label="Stored message">
            <select value="" onChange={e => load(e.target.value)} aria-label="Stored message">
              <option value="">{(stored.data?.items.length ?? 0) === 0 ? 'No stored messages yet' : 'Load a stored message…'}</option>
              {(stored.data?.items ?? []).map(m => <option key={m.id} value={m.id}>{fmt(m.receivedAt)} · {m.status}</option>)}
            </select>
          </Field>
          <Field label="Message"><textarea className="code" rows={12} spellCheck={false} value={text} onChange={e => setText(e.target.value)} placeholder="Paste a message, or load a stored one" data-testid="debug-input" /></Field>
          <Field label="Source map (JSON)"><textarea className="code" rows={3} spellCheck={false} value={map} onChange={e => setMap(e.target.value)} aria-label="Source map" /></Field>
          <div className="row"><button className="primary" onClick={run} disabled={busy || !text.trim()} data-testid="debug-run">{busy ? 'Running…' : result ? 'Run again' : 'Run'}</button></div>
        </div>
        <div className="stack">
          {!result && <div className="muted">Run a message to see each step here.</div>}
          {result && <>
            <div className="row"><strong>Result</strong> <Badge status={result.status} />{result.error && <span className="small muted">{result.error}</span>}</div>
            <div className="debug-steps" role="list" data-testid="debug-steps">
              {result.steps.map((s, i) => (
                <button key={s.id} role="listitem" className={i === selected ? 'sm on' : 'sm'} onClick={() => setSelected(i)}>
                  {i + 1}. {s.name} <Badge status={STEP_BADGE[s.status] ?? 'RECEIVED'} />
                </button>
              ))}
            </div>
            {step && (
              <div className="stack" data-testid="debug-step">
                <div className="small muted">After “{step.name}” · {step.millis} ms</div>
                {step.error && <div className="error">{step.error}</div>}
                {step.status === 'filtered' && <div className="notice">The message was filtered out here; no later step ran.</div>}
                <Field label="Message"><textarea className="code" rows={8} readOnly value={step.message} /></Field>
                <div className="grid2">
                  <Field label="Channel map"><MapView map={step.channelMap} /></Field>
                  <Field label="Source map"><MapView map={step.sourceMap} /></Field>
                </div>
                <Field label="Log">{step.logs.length === 0 ? <div className="small muted">Nothing logged</div> : <pre className="log">{step.logs.join('\n')}</pre>}</Field>
              </div>
            )}
            <Field label="Would be sent (nothing was delivered)">
              {result.deliveries.length === 0 ? <div className="small muted">No destination would receive this message.</div> : (
                <div className="stack">{result.deliveries.map(d => (
                  <div key={d.destination} className="card"><div className="row"><strong>{d.destination}</strong> <Badge status={d.status} /></div>
                    {d.sent != null ? <><div className="small muted">Written by its template (File content / Message to send):</div><pre className="log" data-testid="debug-sent">{d.sent}</pre></> : d.payload && <pre className="log">{d.payload}</pre>}</div>))}</div>)}
            </Field>
          </>}
        </div>
      </div>
    </div>
  )
}
