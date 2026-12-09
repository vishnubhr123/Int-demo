import { useEffect, useState } from 'react'
import { api } from '../api'
import { useAuth } from '../auth'
import { ContentView } from '../components/MessageContent'
import { ToastContainer, toast } from '../components/Toast'
import { ErrorText, fmt, useAsync } from '../ui'

interface PartnerMe { name: string; stage: string; maxUploadBytes: number; extensions: string[]; canUpload: boolean; requestedAt?: string | null; approvedAt?: string | null }
interface PMsg { id: string; receivedAt: string; status: string; fileName: string; documentType: string; control: string; acknowledgment?: string | null; ta1?: string | null; as2Receipt?: string | null }
interface PDetail { message: PMsg; content?: string | null; acknowledgment?: string | null; validation?: string | null; error?: string | null }
interface Onboarding { stage: string; ready: boolean; requestedAt?: string | null; approvedAt?: string | null; items: { key: string; label: string; required: boolean; done: boolean; at?: string | null; note: string }[] }
interface Period { days: number; messages: number; ackOnTimePercent?: number | null; errorPercent: number; onTimePercent?: number | null; ackMet: boolean; errorMet: boolean; onTimeMet: boolean }
interface Slos { targets: { ackMinutes?: number | null; maxErrorPercent?: number | null; onTimePercent?: number | null }; last7: Period; last30: Period }

const STATUS: Record<string, string> = { SENT: 'good', PROCESSED: 'good', ERROR: 'bad', HELD: 'warn', QUEUED: '', FILTERED: '' }

/** The partner portal: what a trading partner sees after signing in. Only its own files, acknowledgments and onboarding. */
export function PartnerPortal() {
  const { me, logout } = useAuth()
  const info = useAsync(() => api<PartnerMe>('/api/partner/me'), [])
  const [tab, setTab] = useState('files')
  const needsMfa = info.error?.includes('two-step') ?? false
  return (
    <div className="partner-portal" data-testid="partner-portal">
      <header className="pp-top">
        <strong>{info.data?.name ?? 'Partner portal'}</strong>
        {info.data && <span className={`pill sm ${info.data.stage === 'production' ? 'good' : 'warn'}`}>{info.data.stage}</span>}
        <span style={{ flex: 1 }} />
        <span className="small muted">{me?.email}</span>
        <button className="sm" onClick={logout}>Sign out</button>
      </header>
      <main className="pp-main">
        {needsMfa ? <MfaSetup onDone={logout} /> : <>
          <ErrorText error={info.error} />
          <nav className="row pp-tabs" role="tablist">
            {[['files', 'Files'], ['upload', 'Send a file'], ['onboarding', 'Onboarding'], ['slos', 'Service levels'], ['transactions', 'Orders and claims']].map(([k, l]) =>
              <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'primary' : ''} onClick={() => setTab(k)}>{l}</button>)}
          </nav>
          {tab === 'files' && <Files />}
          {tab === 'upload' && info.data && <Upload me={info.data} onSent={() => setTab('files')} />}
          {tab === 'onboarding' && <OnboardingView />}
          {tab === 'slos' && <SloView />}
          {tab === 'transactions' && <TransactionsView />}
        </>}
      </main>
      <ToastContainer />
    </div>
  )
}

function MfaSetup({ onDone }: { onDone: () => void }) {
  const [s, setS] = useState<{ secret: string; uri: string } | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { api<{ secret: string; uri: string }>('/api/auth/mfa/setup', { body: {} }).then(setS).catch(e => setError((e as Error).message)) }, [])
  async function enable() {
    try { await api('/api/auth/mfa/enable', { body: { code } }); toast.success('Two-step sign-in is on. Sign in again with a code.'); setTimeout(onDone, 1500) } catch (e) { setError((e as Error).message) }
  }
  return (
    <div className="card stack" data-testid="partner-mfa" style={{ maxWidth: 520 }}>
      <h3 style={{ margin: 0 }}>Set up two-step sign-in</h3>
      <p className="small">The partner portal needs a code from an authenticator app (Microsoft or Google Authenticator) at every sign-in. Add this key to the app, then enter the 6-digit code it shows.</p>
      {s && <><code className="mono" style={{ wordBreak: 'break-all' }}>{s.secret}</code><div className="small muted" style={{ wordBreak: 'break-all' }}>{s.uri}</div></>}
      <input value={code} onChange={e => setCode(e.target.value)} placeholder="123456" inputMode="numeric" maxLength={6} aria-label="Code" style={{ maxWidth: 140 }} />
      <ErrorText error={error} />
      <div><button className="primary" disabled={code.length !== 6} onClick={enable}>Switch on</button></div>
    </div>
  )
}

function Files() {
  const [status, setStatus] = useState('all')
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<string | null>(null)
  const q = useAsync(() => api<{ total: number; items: PMsg[] }>(`/api/partner/messages?status=${status}&limit=50&offset=${page * 50}`), [status, page], 30000)
  return (
    <div className="stack">
      <div className="row">
        <label className="small">Status <select value={status} onChange={e => { setStatus(e.target.value); setPage(0) }}>{['all', 'SENT', 'PROCESSED', 'QUEUED', 'ERROR', 'HELD', 'FILTERED'].map(s => <option key={s}>{s}</option>)}</select></label>
        <span style={{ flex: 1 }} /><span className="small muted">{q.data?.total ?? 0} file(s)</span>
        <button className="sm" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Previous</button>
        <button className="sm" disabled={!q.data || (page + 1) * 50 >= q.data.total} onClick={() => setPage(p => p + 1)}>Next</button>
      </div>
      <ErrorText error={q.error} />
      <div className="table-scroll" data-testid="partner-files">
        <table className="dense">
          <thead><tr><th>Received</th><th>File</th><th>Document</th><th>Control</th><th>Status</th><th>997 / 999</th><th>TA1</th><th>AS2 receipt</th></tr></thead>
          <tbody>{(q.data?.items ?? []).map(m => (
            <tr key={m.id} className="clickable" onClick={() => setOpen(m.id)}>
              <td className="small">{fmt(m.receivedAt)}</td><td className="small">{m.fileName}</td><td className="small">{m.documentType}</td><td className="mono small">{m.control}</td>
              <td><span className={`pill sm ${STATUS[m.status] ?? ''}`}>{m.status}</span></td>
              <td className="small">{m.acknowledgment ?? ''}</td><td className="small">{m.ta1 ?? ''}</td><td className="small">{m.as2Receipt ?? ''}</td>
            </tr>))}
            {q.data && q.data.items.length === 0 && <tr><td colSpan={8} className="mb-empty">No files yet.</td></tr>}</tbody>
        </table>
      </div>
      {open && <FileDetail id={open} onClose={() => setOpen(null)} />}
    </div>
  )
}

function FileDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const d = useAsync(() => api<PDetail>(`/api/partner/messages/${id}`), [id])
  return (
    <div className="card stack" data-testid="partner-file">
      <div className="row between"><strong>{d.data?.message.fileName || 'File'}</strong><button className="sm" onClick={onClose}>Close</button></div>
      <ErrorText error={d.error} />
      {d.data && <>
        <div className="small">{d.data.message.documentType} · {d.data.message.status} · received {fmt(d.data.message.receivedAt)}</div>
        {d.data.error && <div className="error">{d.data.error}</div>}
        {d.data.validation && <pre className="mail-preview">{d.data.validation}</pre>}
        {d.data.acknowledgment && <><h4 style={{ margin: 0 }}>Our acknowledgment</h4><ContentView text={d.data.acknowledgment} name="acknowledgment" /></>}
        <h4 style={{ margin: 0 }}>Your file</h4><ContentView text={d.data.content ?? ''} name={d.data.message.fileName || 'file'} />
      </>}
    </div>
  )
}

function Upload({ me, onSent }: { me: PartnerMe; onSent: () => void }) {
  const [file, setFile] = useState<{ name: string; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ status: string; stage: string; acknowledgment?: string | null; validation?: string | null; error?: string | null } | null>(null)
  const [error, setError] = useState<string | null>(null)
  async function send() {
    if (!file) return
    setBusy(true); setError(null); setResult(null)
    try { setResult(await api('/api/partner/upload', { body: { fileName: file.name, content: file.text } })) } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="card stack" data-testid="partner-upload">
      <p className="small">Files go to the <strong>{me.stage}</strong> path. Accepted: {me.extensions.join(', ')}, up to {(me.maxUploadBytes / 1024 / 1024).toFixed(1)} MB.</p>
      {!me.canUpload && <div className="notice">Uploads are not open yet. Your contact sets them up.</div>}
      <input type="file" aria-label="File" onChange={async e => { const f = e.target.files?.[0]; if (f) setFile({ name: f.name, text: await f.text() }) }} />
      <ErrorText error={error} />
      <div className="row"><button className="primary" disabled={!file || busy || !me.canUpload} onClick={send}>{busy ? 'Sending…' : 'Send'}</button>{result && <button onClick={onSent}>See my files</button>}</div>
      {result && <div className="stack" data-testid="partner-upload-result">
        <div><span className={`pill ${STATUS[result.status] ?? ''}`}>{result.status}</span> <span className="small muted">({result.stage})</span></div>
        {result.error && <div className="error">{result.error}</div>}
        {result.validation && <pre className="mail-preview">{result.validation}</pre>}
        {result.acknowledgment && <ContentView text={result.acknowledgment} name="acknowledgment" />}
      </div>}
    </div>
  )
}

function OnboardingView() {
  const o = useAsync(() => api<Onboarding>('/api/partner/onboarding'), [])
  async function request() {
    try { await api('/api/partner/onboarding/request-production', { body: {} }); toast.success('Production requested. Your contact approves it.'); o.reload() } catch (e) { toast.error((e as Error).message) }
  }
  if (!o.data) return <ErrorText error={o.error} />
  return (
    <div className="card stack" data-testid="partner-onboarding">
      <div className="row"><strong>Stage: {o.data.stage}</strong>{o.data.requestedAt && !o.data.approvedAt && <span className="pill warn sm">production requested {fmt(o.data.requestedAt)}</span>}{o.data.approvedAt && <span className="pill good sm">approved {fmt(o.data.approvedAt)}</span>}</div>
      <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>{o.data.items.map(i => <li key={i.key} className="row"><span className={`pill sm ${i.done ? 'good' : ''}`}>{i.done ? 'done' : 'open'}</span> {i.label}{!i.required && <span className="small muted"> (if used)</span>}{i.note && <span className="small muted"> · {i.note}</span>}</li>)}</ul>
      {o.data.stage === 'test' && <div><button className="primary" disabled={!o.data.ready || !!o.data.requestedAt} onClick={request}>Ask for production</button></div>}
    </div>
  )
}

function SloView() {
  const s = useAsync(() => api<Slos>('/api/partner/slos'), [])
  if (!s.data) return <ErrorText error={s.error} />
  const t = s.data.targets
  const row = (p: Period) => <tr key={p.days}><td>Last {p.days} days</td><td className="num">{p.messages}</td>
    <td className={p.ackMet ? '' : 'bad-text'}>{p.ackOnTimePercent ?? '-'}{p.ackOnTimePercent !== null && p.ackOnTimePercent !== undefined ? '%' : ''}</td>
    <td className={p.errorMet ? '' : 'bad-text'}>{p.errorPercent}%</td><td className={p.onTimeMet ? '' : 'bad-text'}>{p.onTimePercent ?? '-'}{p.onTimePercent !== null && p.onTimePercent !== undefined ? '%' : ''}</td></tr>
  return (
    <div className="card stack" data-testid="partner-slos">
      <p className="small">Targets: acknowledged within {t.ackMinutes ?? '-'} minutes · errors below {t.maxErrorPercent ?? '-'}% · orders and claims complete on time {t.onTimePercent ?? '-'}%</p>
      <table className="dense"><thead><tr><th>Period</th><th className="num">Files</th><th>Acknowledged in time</th><th>Errors</th><th>On time</th></tr></thead><tbody>{row(s.data.last7)}{row(s.data.last30)}</tbody></table>
    </div>
  )
}

function TransactionsView() {
  const t = useAsync(() => api<{ id: string; process: string; key: string; status: string; openedAt: string; steps: string[] }[]>('/api/partner/transactions'), [])
  return (
    <div className="table-scroll" data-testid="partner-transactions">
      <ErrorText error={t.error} />
      <table className="dense"><thead><tr><th>Number</th><th>Process</th><th>Status</th><th>Documents</th><th>Opened</th></tr></thead>
        <tbody>{(t.data ?? []).map(x => <tr key={x.id}><td className="mono small">{x.key}</td><td className="small">{x.process}</td><td><span className="pill sm">{x.status}</span></td><td className="small">{x.steps.join(' · ')}</td><td className="small">{fmt(x.openedAt)}</td></tr>)}
          {t.data && t.data.length === 0 && <tr><td colSpan={5} className="mb-empty">No orders or claims yet.</td></tr>}</tbody></table>
    </div>
  )
}
