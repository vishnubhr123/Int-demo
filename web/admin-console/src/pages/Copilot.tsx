import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { toast } from '../components/Toast'
import { ErrorText, PageHead, fmt, useAsync } from '../ui'
/*
 * Copilot: the monitor (always on, no AI needed) next to a chat that answers from live data and suggests changes.
 * A suggestion is one ordinary API call; it runs only when the user presses its button, with the user's own permissions.
 */
export interface SuggestedAction { title: string; method: string; url: string; body?: unknown; kind: string; deployAfter: boolean }
export interface Finding { severity: 'critical' | 'warning' | 'info'; title: string; detail: string; channel?: string | null; channelId?: string | null; hints: string[]; actions: SuggestedAction[] }
export interface MonitorReport { checkedAt: string; status: 'good' | 'warning' | 'critical'; summary: string; channels: number; running: number; received24h: number; errors24h: number; findings: Finding[] }
interface ErrorGroup { channel: string; channelId: string; error: string; count: number; last: string; exampleMessageId: string; hints: string[] }
interface Reply { text: string; actions: SuggestedAction[]; trace: string[]; usedAi: boolean; monitor?: MonitorReport | null; errors?: ErrorGroup[] | null }
interface Turn { role: 'user' | 'copilot'; text: string; reply?: Reply }

// only these calls can be made from a suggestion
const ALLOWED: [string, RegExp][] = [
  ['POST', /^\/api\/router$/], ['POST', /^\/api\/channels$/], ['POST', /^\/api\/channels\/[0-9a-f-]{36}\/(deploy|undeploy)$/], ['POST', /^\/api\/messages\/bulk-reprocess$/],
]
const allowed = (a: SuggestedAction) => ALLOWED.some(([m, r]) => m === a.method && r.test(a.url))
const SEV: Record<string, string> = { critical: 'bad', warning: 'warn', info: '' }
const EXAMPLES = ['What is wrong right now?', 'Show the errors of the last day', 'channels', 'Create a router for 810, 855 and 856 as json named Supply, vendor Acme id 5550001234']

/** One suggestion: shows what it does, runs it on click and reports the result. */
export function ActionButton({ action, onDone }: { action: SuggestedAction; onDone?: () => void }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'failed'>('idle')
  const [msg, setMsg] = useState<string | null>(null)
  async function run() {
    if (!allowed(action)) { setState('failed'); setMsg('This suggestion is not allowed.'); return }
    setState('busy'); setMsg(null)
    try {
      const r = await api<Record<string, unknown>>(action.url, { method: action.method, body: action.body ?? undefined })
      if (action.deployAfter && typeof r?.id === 'string') await api(`/api/channels/${r.id}/deploy`, { method: 'POST' })
      const extra = Array.isArray(r?.deployErrors) && r.deployErrors.length ? ' Some channels did not start: ' + (r.deployErrors as string[]).join(' ') : typeof r?.done === 'number' ? ` ${r.done} message(s) reprocessed.` : ''
      setState('done'); setMsg('Done.' + extra); toast.success(action.title + ': done'); onDone?.()
    } catch (e) { setState('failed'); setMsg((e as Error).message) }
  }
  return (
    <div className="row" style={{ marginTop: 6 }} data-testid="copilot-action">
      <button className={action.kind === 'stop' ? '' : 'primary'} disabled={state === 'busy' || state === 'done'} onClick={run}>{state === 'done' ? '✓ ' : ''}{action.title}</button>
      {msg && <span className={`small ${state === 'failed' ? 'bad' : 'muted'}`}>{msg}</span>}
    </div>
  )
}

export function MonitorPanel({ report, error, onDone }: { report: MonitorReport | null; error: string | null; onDone: () => void }) {
  return (
    <div className="card" data-testid="copilot-monitor">
      <div className="row between">
        <h3 style={{ margin: 0 }}>Monitor</h3>
        {report && <span className={`pill ${report.status === 'good' ? 'good' : report.status === 'critical' ? 'bad' : 'warn'}`} data-testid="monitor-status">{report.status === 'good' ? 'All good' : report.status === 'critical' ? 'Needs attention' : 'Warnings'}</span>}
      </div>
      <ErrorText error={error} />
      {report && <>
        <p className="small" style={{ marginBottom: 6 }}>{report.summary}</p>
        <p className="muted small" style={{ marginTop: 0 }}>Checked {fmt(report.checkedAt)}. Looks for channels that stopped or failed, errors and error spikes, far fewer messages than usual, and deliveries that fail or wait.</p>
        {report.findings.map((f, i) => <div key={i} className="card" style={{ marginTop: 8, padding: 10 }} data-testid="monitor-finding">
          <div><span className={`pill sm ${SEV[f.severity]}`} style={{ marginLeft: 0, marginRight: 6 }}>{f.severity}</span><strong>{f.title}</strong></div>
          {f.detail && <div className="small" style={{ marginTop: 4 }}>{f.detail}</div>}
          {f.hints.map(h => <div key={h} className="muted small">💡 {h}</div>)}
          <div className="row">{f.channelId && <Link className="small" to={`/message-browser?channelId=${f.channelId}`}>Open messages</Link>}</div>
          {f.actions.map(a => <ActionButton key={a.title} action={a} onDone={onDone} />)}
        </div>)}
      </>}
    </div>
  )
}

export function CopilotPage() {
  const status = useAsync(() => api<{ available: boolean; provider: string; masksData: boolean }>('/api/copilot/status'), [])
  const monitor = useAsync(() => api<MonitorReport>('/api/copilot/monitor'), [], 60000)
  const [turns, setTurns] = useState<Turn[]>(() => { try { return JSON.parse(sessionStorage.getItem('nb.copilot') ?? '[]') } catch { return [] } })
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { sessionStorage.setItem('nb.copilot', JSON.stringify(turns.slice(-30))); end.current?.scrollIntoView({ block: 'end' }) }, [turns])

  async function ask(text: string) {
    const question = text.trim()
    if (!question || busy) return
    setErr(null); setBusy(true); setQ('')
    const history = turns.map(t => ({ role: t.role, text: t.text }))
    setTurns(ts => [...ts, { role: 'user', text: question }])
    try {
      const reply = await api<Reply>('/api/copilot/ask', { body: { question, history } })
      setTurns(ts => [...ts, { role: 'copilot', text: reply.text, reply }])
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <>
      <PageHead title="Copilot">
        <span className="muted small" data-testid="copilot-mode">{status.data ? (status.data.available ? `AI: ${status.data.provider}${status.data.masksData ? ' · message data masked' : ''}` : 'AI not connected: plain commands') : ''}</span>
      </PageHead>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(320px, 2fr) 3fr', gap: 14, alignItems: 'start' }}>
        <MonitorPanel report={monitor.data} error={monitor.error} onDone={monitor.reload} />
        <div className="card" data-testid="copilot-chat">
          <div className="row between"><h3 style={{ margin: 0 }}>Ask</h3>{turns.length > 0 && <button className="sm" onClick={() => setTurns([])}>Clear</button>}</div>
          {status.data && !status.data.available && <p className="muted small">No AI service is connected, so I understand plain commands (type <em>help</em>). An administrator can connect one (Ai:Provider openai with a local Ollama, or Bedrock) to ask anything in your own words.</p>}
          <div style={{ maxHeight: 560, overflow: 'auto', marginTop: 8 }}>
            {turns.length === 0 && <div className="row" style={{ marginBottom: 8 }}>{EXAMPLES.map(e => <button key={e} className="sm" onClick={() => ask(e)}>{e}</button>)}</div>}
            {turns.map((t, i) => <div key={i} style={{ margin: '8px 0', textAlign: t.role === 'user' ? 'right' : 'left' }} data-testid={t.role === 'user' ? 'copilot-q' : 'copilot-a'}>
              <div style={{ display: 'inline-block', maxWidth: '92%', textAlign: 'left', padding: '8px 12px', borderRadius: 10, background: t.role === 'user' ? 'var(--nb-primary, #005390)' : 'var(--panel-2, #f3f6fa)', color: t.role === 'user' ? '#fff' : undefined, whiteSpace: 'pre-wrap' }} className="small">
                {t.text}
                {t.reply?.errors && t.reply.errors.length > 0 && <div style={{ marginTop: 6 }}>{t.reply.errors.slice(0, 5).map(g => <div key={g.exampleMessageId}><Link to={`/messages?id=${g.exampleMessageId}`}>Example message</Link> <span className="muted">({g.channel})</span></div>)}</div>}
                {t.reply?.actions.map(a => <ActionButton key={a.title} action={a} onDone={monitor.reload} />)}
                {t.reply && <div className="muted" style={{ fontSize: 11, marginTop: 6 }}>{t.reply.usedAi ? 'AI' : 'Without AI'}{t.reply.trace.length ? ' · used: ' + t.reply.trace.join(', ') : ''}</div>}
              </div>
            </div>)}
            {busy && <div className="muted small">Thinking…</div>}
            <div ref={end} />
          </div>
          <ErrorText error={err} />
          <form className="row" style={{ marginTop: 8 }} onSubmit={e => { e.preventDefault(); ask(q) }}>
            <input className="grow" value={q} onChange={e => setQ(e.target.value)} placeholder="Ask about channels, errors, or what to set up…" aria-label="Ask Copilot" maxLength={4000} />
            <button className="primary" disabled={busy || !q.trim()} data-testid="copilot-send">Ask</button>
          </form>
        </div>
      </div>
    </>
  )
}

/** One line on the dashboard: the monitor's verdict and a link to the Copilot. */
export function MonitorStrip() {
  const m = useAsync(() => api<MonitorReport>('/api/copilot/monitor'), [], 60000)
  if (!m.data) return null
  const r = m.data
  return (
    <div className="card row between" style={{ padding: '8px 14px', marginBottom: 12 }} data-testid="monitor-strip">
      <div className="row">
        <span className={`pill ${r.status === 'good' ? 'good' : r.status === 'critical' ? 'bad' : 'warn'}`}>{r.status === 'good' ? 'All good' : r.status === 'critical' ? 'Needs attention' : 'Warnings'}</span>
        <span className="small">{r.findings[0] ? r.findings[0].title + (r.findings.length > 1 ? ` (+${r.findings.length - 1} more)` : '') : r.summary}</span>
      </div>
      <Link to="/copilot" className="small">Open Copilot</Link>
    </div>
  )
}
