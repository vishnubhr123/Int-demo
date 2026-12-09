import { useState, type ChangeEvent } from 'react'
import { api, authHeaders } from '../api'
import { useAuth } from '../auth'
import { toast } from '../components/Toast'
import { ErrorText, Field, Modal, PageHead, fmt, useAsync } from '../ui'

type Files = Record<string, string>
interface PlanItem { path: string; kind: string; name: string; action: 'add' | 'change' | 'same' | 'keep'; lines?: { kind: string; text: string }[] | null }
interface Plan { items: PlanItem[]; onlyHere: PlanItem[]; blocking: string[]; warnings: string[]; missingConfigKeys: string[]; planHash: string; changes: number; canApply: boolean }
interface Apply { id: string; source: string; appliedBy: string; appliedAt: string; items: { kind: string; name: string; action: string }[]; rolledBackAt?: string | null; rolledBackBy?: string | null }
interface Release { id: string; name: string; note: string; createdBy: string; createdAt: string; configKeys: string[]; items: { kind: string; name: string }[] }
interface Promotion { id: string; releaseId: string; releaseName: string; targetUrl: string; plan: Plan; status: string; requestedBy: string; requestedAt: string; decidedBy?: string | null; decidedAt?: string | null; error?: string | null; rolledBackBy?: string | null; rolledBackAt?: string | null }
interface GitSettings { enabled: boolean; remoteUrl: string; branch: string; lastCommit: string; lastError: string; lastSyncAt?: string | null; deployKey: string; httpToken: string }
interface Drift { inSync: boolean; head?: string | null; pendingChanges: number; differences: { path: string; change: string; lines?: { kind: string; text: string }[] | null }[]; error?: string | null }

const kindLabel: Record<string, string> = { channel: 'Channel', mapping: 'Mapping', code: 'Code library', alert: 'Alert' }
const err = (e: unknown) => toast.error((e as Error).message)

/** Change management: the configuration as a folder of files, releases promoted with approval, and Git. */
export function Environments() {
  const { can } = useAuth()
  const [tab, setTab] = useState<'files' | 'releases' | 'git'>('files')
  return (
    <>
      <PageHead title="Environments" />
      <p className="muted small">Move configuration between test and production. Secret values never travel: passwords and tokens are masked, and configuration keys go by name only.</p>
      <div className="tabs">
        {([['files', 'Export & import'], ['releases', 'Releases'], ['git', 'Git']] as const).map(([k, l]) => <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'files' && <FilesTab isAdmin={can('Admin')} />}
      {tab === 'releases' && <ReleasesTab />}
      {tab === 'git' && (can('Admin') ? <GitTab /> : <p className="muted">Only administrators can set up Git.</p>)}
    </>
  )
}

export function PlanView({ plan }: { plan: Plan }) {
  const [open, setOpen] = useState<string | null>(null)
  const changed = plan.items.filter(i => i.action !== 'same')
  return (
    <div className="stack" data-testid="plan">
      {plan.blocking.length > 0 && <div className="error"><strong>Cannot apply:</strong><ul>{plan.blocking.map((b, i) => <li key={i}>{b}</li>)}</ul></div>}
      {plan.warnings.length > 0 && <div className="notice"><ul>{plan.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></div>}
      <div className="small muted">{plan.changes} change(s), {plan.items.length - changed.length} unchanged, {plan.onlyHere.length} only here (kept).</div>
      <div className="table-scroll"><table className="dense"><thead><tr><th>Change</th><th>Kind</th><th>Name</th><th>File</th></tr></thead>
        <tbody>{changed.map(i => (
          <tr key={i.path}><td><span className={`pill sm ${i.action === 'add' ? 'good' : 'warn'}`}>{i.action}</span></td><td>{kindLabel[i.kind] ?? i.kind}</td><td>{i.name}</td>
            <td className="mono small">{i.lines ? <a href="#" onClick={e => { e.preventDefault(); setOpen(open === i.path ? null : i.path) }}>{i.path}</a> : i.path}</td></tr>
        ))}{changed.length === 0 && <tr><td colSpan={4} className="mb-empty">Nothing to change.</td></tr>}</tbody></table></div>
      {open && <pre className="diff small">{plan.items.find(i => i.path === open)?.lines?.map((l, n) => <div key={n} className={l.kind === '+' ? 'diff-add' : l.kind === '-' ? 'diff-del' : ''}>{l.kind} {l.text}</div>)}</pre>}
    </div>
  )
}

function FilesTab({ isAdmin }: { isAdmin: boolean }) {
  const [files, setFiles] = useState<Files | null>(null)
  const [plan, setPlan] = useState<Plan | null>(null)
  const [busy, setBusy] = useState(false)
  const applies = useAsync(() => (isAdmin ? api<Apply[]>('/api/workspace/applies') : Promise.resolve([])), [isAdmin])
  async function download() {
    try {
      const r = await fetch('/api/workspace/export.zip', { headers: authHeaders() })
      if (!r.ok) throw new Error(`Export failed (${r.status})`)
      const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = 'nexbridge-workspace.zip'; a.click(); URL.revokeObjectURL(a.href)
    } catch (e) { err(e) }
  }
  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]; e.target.value = ''
    if (!f) return
    setBusy(true); setPlan(null)
    try {
      const r = await fetch('/api/workspace/unzip', { method: 'POST', headers: authHeaders(), body: f })
      const d = await r.json()
      if (!r.ok) throw new Error(d.error ?? `Upload failed (${r.status})`)
      setFiles(d.files)
      setPlan(await api<Plan>('/api/workspace/plan', { body: { files: d.files } }))
    } catch (e2) { err(e2) } finally { setBusy(false) }
  }
  async function apply() {
    if (!files || !plan) return
    setBusy(true)
    try {
      const r = await api<{ applied: number; deployErrors: string[] }>('/api/workspace/apply', { body: { files, planHash: plan.planHash, source: 'import (console)' } })
      toast.success(`${r.applied} item(s) applied.${r.deployErrors.length ? ' Redeploy problems: ' + r.deployErrors.join('; ') : ''}`)
      setPlan(null); setFiles(null); applies.reload()
    } catch (e) { err(e) } finally { setBusy(false) }
  }
  async function rollback(a: Apply) {
    if (!confirm(`Put back everything "${a.source}" changed on ${fmt(a.appliedAt)}? Items it added are removed.`)) return
    try { await api(`/api/workspace/applies/${a.id}/rollback`, { body: {} }); toast.success('Rolled back.'); applies.reload() } catch (e) { err(e) }
  }
  return (
    <div className="stack">
      <div className="card stack">
        <strong>Export</strong>
        <p className="small muted">One JSON file per channel, mapping, code library entry and alert rule, in folders, with stable ordering: the same configuration always gives the same files, so they work well in Git.</p>
        <div className="row"><button onClick={download}>Download folder (zip)</button></div>
      </div>
      <div className="card stack">
        <strong>Import</strong>
        <p className="small muted">Choose an exported zip. You see every difference first; nothing changes until you apply. Applying changes everything or nothing, and can be rolled back.</p>
        <label className="row"><input type="file" accept=".zip" onChange={pick} disabled={busy} aria-label="Workspace zip" data-testid="ws-upload" /></label>
        {plan && <PlanView plan={plan} />}
        {plan && isAdmin && <div className="row"><button className="primary" disabled={busy || !plan.canApply || plan.changes === 0} onClick={apply}>Apply {plan.changes} change(s)</button><button onClick={() => { setPlan(null); setFiles(null) }}>Cancel</button></div>}
        {plan && !isAdmin && <div className="small muted">An administrator applies imports.</div>}
      </div>
      {isAdmin && (
        <div className="card">
          <strong>Applied here</strong>
          <ErrorText error={applies.error} />
          <div className="table-scroll"><table className="dense"><thead><tr><th>When</th><th>From</th><th>By</th><th>Items</th><th></th></tr></thead>
            <tbody>{(applies.data ?? []).map(a => (
              <tr key={a.id}><td className="small">{fmt(a.appliedAt)}</td><td>{a.source}</td><td className="small">{a.appliedBy}</td><td className="small">{a.items.map(i => `${i.action} ${i.name}`).join(', ')}</td>
                <td>{a.rolledBackAt ? <span className="small muted">rolled back by {a.rolledBackBy}</span> : <button className="sm" onClick={() => rollback(a)}>Roll back</button>}</td></tr>
            ))}{applies.data?.length === 0 && <tr><td colSpan={5} className="mb-empty">Nothing imported yet.</td></tr>}</tbody></table></div>
        </div>
      )}
    </div>
  )
}

function ReleasesTab() {
  const { me } = useAuth()
  const releases = useAsync(() => api<Release[]>('/api/releases'), [])
  const promotions = useAsync(() => api<Promotion[]>('/api/releases/promotions'), [])
  const [creating, setCreating] = useState(false)
  const [promote, setPromote] = useState<Release | null>(null)
  const [view, setView] = useState<Promotion | null>(null)
  const reload = () => { releases.reload(); promotions.reload() }
  async function act(p: Promotion, what: 'approve' | 'reject' | 'rollback') {
    if (what === 'rollback' && !confirm(`Roll back "${p.releaseName}" on ${p.targetUrl}? Every item goes back to how it was before.`)) return
    try { await api(`/api/releases/promotions/${p.id}/${what}`, { body: {} }); toast.success(what === 'approve' ? 'Promoted.' : what === 'reject' ? 'Rejected.' : 'Rolled back.'); setView(null); reload() } catch (e) { err(e); reload() }
  }
  return (
    <div className="stack">
      <div className="row"><button className="primary" onClick={() => setCreating(true)}>New release</button></div>
      <ErrorText error={releases.error} />
      <div className="table-scroll" data-testid="releases">
        <div className="table-scroll"><table className="dense"><thead><tr><th>Release</th><th>Items</th><th>Configuration keys</th><th>By</th><th></th></tr></thead>
          <tbody>{(releases.data ?? []).map(r => (
            <tr key={r.id}><td><strong>{r.name}</strong>{r.note && <div className="small muted">{r.note}</div>}</td>
              <td className="small">{r.items.map(i => `${kindLabel[i.kind ?? ''] ?? i.kind} ${i.name}`).join(', ')}</td>
              <td className="small mono">{r.configKeys.join(', ') || 'none'}</td><td className="small">{r.createdBy}<br />{fmt(r.createdAt)}</td>
              <td><button className="sm" onClick={() => setPromote(r)}>Promote…</button></td></tr>
          ))}{releases.data?.length === 0 && <tr><td colSpan={5} className="mb-empty">No releases yet.</td></tr>}</tbody></table></div>
      </div>
      <div className="card">
        <strong>Promotions</strong>
        <div className="table-scroll"><table className="dense" data-testid="promotions"><thead><tr><th>Release</th><th>Target</th><th>Changes</th><th>Status</th><th>Requested</th><th>Decided</th><th></th></tr></thead>
          <tbody>{(promotions.data ?? []).map(p => (
            <tr key={p.id}><td>{p.releaseName}</td><td className="small mono">{p.targetUrl}</td><td>{p.plan.changes}</td>
              <td><span className={`pill sm ${p.status === 'APPLIED' ? 'good' : p.status === 'PENDING' ? 'warn' : ''}`}>{p.status.toLowerCase().replace('_', ' ')}</span>{p.error && <div className="small diff-fail">{p.error}</div>}</td>
              <td className="small">{p.requestedBy}<br />{fmt(p.requestedAt)}</td><td className="small">{p.decidedBy ? <>{p.decidedBy}<br />{fmt(p.decidedAt!)}</> : ''}</td>
              <td className="row"><button className="sm" onClick={() => setView(p)}>Diff</button>
                {p.status === 'PENDING' && p.requestedBy !== me?.email && <button className="sm primary" onClick={() => act(p, 'approve')}>Approve</button>}
                {p.status === 'PENDING' && <button className="sm" onClick={() => act(p, 'reject')}>Reject</button>}
                {p.status === 'APPLIED' && <button className="sm danger" onClick={() => act(p, 'rollback')}>Roll back</button>}</td></tr>
          ))}{promotions.data?.length === 0 && <tr><td colSpan={7} className="mb-empty">No promotions yet.</td></tr>}</tbody></table></div>
        <div className="small muted">Someone other than the requester approves. The target applies all items or none.</div>
      </div>
      {creating && <NewRelease onClose={() => setCreating(false)} onDone={() => { setCreating(false); reload() }} />}
      {promote && <PromoteForm release={promote} onClose={() => setPromote(null)} onDone={() => { setPromote(null); reload() }} />}
      {view && <Modal title={`${view.releaseName} → ${view.targetUrl}`} onClose={() => setView(null)} wide><PlanView plan={view.plan} /></Modal>}
    </div>
  )
}

function NewRelease({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const lists = useAsync(async () => ({
    channels: (await api<{ name: string }[]>('/api/channels')).map(x => x.name),
    mappings: (await api<{ name: string }[]>('/api/mappings')).map(x => x.name),
    codeLibrary: (await api<{ name: string }[]>('/api/code-library')).map(x => x.name),
    alerts: (await api<{ name: string }[]>('/api/alerts')).map(x => x.name),
  }), [])
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [picked, setPicked] = useState<Record<string, string[]>>({ channels: [], mappings: [], codeLibrary: [], alerts: [] })
  const [error, setError] = useState<string | null>(null)
  const toggle = (k: string, n: string) => setPicked(p => ({ ...p, [k]: p[k]!.includes(n) ? p[k]!.filter(x => x !== n) : [...p[k]!, n] }))
  async function save() {
    setError(null)
    try { await api('/api/releases', { body: { name, note, ...picked } }); toast.success('Release created.'); onDone() } catch (e) { setError((e as Error).message) }
  }
  const groups: [keyof NonNullable<typeof lists.data>, string][] = [['channels', 'Channels'], ['mappings', 'Mappings'], ['codeLibrary', 'Code library'], ['alerts', 'Alert rules']]
  return (
    <Modal title="New release" onClose={onClose} wide>
      <div className="stack" data-testid="release-form">
        <div className="grid2">
          <Field label="Name *"><input value={name} onChange={e => setName(e.target.value)} placeholder="2026-12 partner onboarding" /></Field>
          <Field label="Note"><input value={note} onChange={e => setNote(e.target.value)} /></Field>
        </div>
        <p className="small muted">A channel brings the mapping it uses. The configuration keys the items use are listed by name and must exist in the target.</p>
        <div className="grid2">{groups.map(([k, label]) => (
          <Field key={k} label={label}><div className="stack rel-pick">{(lists.data?.[k] ?? []).map(n => <label key={n} className="row small"><input type="checkbox" checked={picked[k]!.includes(n)} onChange={() => toggle(k, n)} /> {n}</label>)}
            {lists.data && lists.data[k].length === 0 && <span className="small muted">none</span>}</div></Field>
        ))}</div>
        <ErrorText error={error} />
        <button className="primary" disabled={!name.trim()} onClick={save}>Create release</button>
      </div>
    </Modal>
  )
}

function PromoteForm({ release, onClose, onDone }: { release: Release; onClose: () => void; onDone: () => void }) {
  const [url, setUrl] = useState('')
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [plan, setPlan] = useState<Plan | null>(null)
  async function request() {
    setBusy(true); setError(null); setPlan(null)
    try {
      const r = await fetch('/api/releases/' + release.id + '/promotions', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ targetUrl: url, token }) })
      const d = await r.json().catch(() => ({}))
      if (r.ok) { toast.success('Promotion requested. Someone else approves it.'); onDone(); return }
      setError(d.error ?? `Request failed (${r.status})`)
      if (d.plan) setPlan(d.plan)
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <Modal title={`Promote ${release.name}`} onClose={onClose} wide>
      <div className="stack">
        <Field label="Target NexBridge *" help="For example https://nexbridge.prod.example.com. For another tenant on this server, use this server's address."><input value={url} onChange={e => setUrl(e.target.value)} /></Field>
        <Field label="API token of the target *" help="Created on the target's API tokens page by an administrator there, with the workspace:read and workspace:write scopes. It is stored encrypted and never shown again."><input type="password" autoComplete="off" value={token} onChange={e => setToken(e.target.value)} /></Field>
        <ErrorText error={error} />
        {plan && <PlanView plan={plan} />}
        <button className="primary" disabled={busy || !url || !token} onClick={request}>Show the diff and request approval</button>
      </div>
    </Modal>
  )
}

function GitTab() {
  const s = useAsync(() => api<GitSettings>('/api/git'), [])
  const log = useAsync(() => api<{ hash: string; author: string; email: string; at: string; message: string }[]>('/api/git/log'), [])
  const [form, setForm] = useState<GitSettings | null>(null)
  const [drift, setDrift] = useState<Drift | null>(null)
  const [busy, setBusy] = useState(false)
  const f = form ?? s.data
  async function save() {
    if (!f) return
    try { await api('/api/git', { method: 'PUT', body: f }); toast.success('Git settings saved.'); setForm(null); s.reload() } catch (e) { err(e) }
  }
  async function run<T>(fn: () => Promise<T>) { setBusy(true); try { return await fn() } catch (e) { err(e) } finally { setBusy(false) } }
  return (
    <div className="stack">
      <ErrorText error={s.error} />
      {f && (
        <div className="card stack" data-testid="git-settings">
          <label className="row"><input type="checkbox" checked={f.enabled} onChange={e => setForm({ ...f, enabled: e.target.checked })} /> Commit every saved change to Git</label>
          <div className="grid2">
            <Field label="Remote repository" help="https://…, ssh://… or git@host:org/repo.git. Empty = history on this server only."><input value={f.remoteUrl} onChange={e => setForm({ ...f, remoteUrl: e.target.value })} /></Field>
            <Field label="Branch"><input value={f.branch} onChange={e => setForm({ ...f, branch: e.target.value })} /></Field>
            <Field label="Deploy key (SSH)" help="Private key with write access to the repository. Stored encrypted."><textarea rows={3} value={f.deployKey} onChange={e => setForm({ ...f, deployKey: e.target.value })} placeholder="-----BEGIN OPENSSH PRIVATE KEY-----" /></Field>
            <Field label="HTTPS token" help="For https remotes (for example a GitHub fine-grained token). Stored encrypted."><input type="password" autoComplete="off" value={f.httpToken} onChange={e => setForm({ ...f, httpToken: e.target.value })} /></Field>
          </div>
          {s.data?.lastError && <div className="error">{s.data.lastError}</div>}
          <div className="small muted">{s.data?.lastCommit ? `Last commit ${s.data.lastCommit.slice(0, 10)} · ${fmt(s.data.lastSyncAt!)}` : 'Nothing committed yet.'}</div>
          <div className="row">
            <button className="primary" onClick={save} disabled={!form}>Save</button>
            <button disabled={busy || !s.data?.enabled} onClick={() => run(async () => { const r = await api<{ commit: string | null }>('/api/git/sync', { body: {} }); toast.success(r.commit ? `Committed ${r.commit.slice(0, 10)}.` : 'Nothing changed.'); s.reload(); log.reload() })}>Commit now</button>
            <button disabled={busy || !s.data?.enabled} onClick={() => run(async () => setDrift(await api<Drift>('/api/git/drift')))}>Check drift</button>
          </div>
        </div>
      )}
      {drift && (
        <div className="card stack" data-testid="git-drift">
          {drift.error ? <div className="error">{drift.error}</div> : drift.inSync ? <div className="notice">The running configuration matches the repository{drift.head ? ` (${drift.head.slice(0, 10)})` : ''}.</div> : (
            <>
              <strong>{drift.differences.length} file(s) differ from the repository</strong>
              <div className="table-scroll"><table className="dense"><thead><tr><th>File</th><th>Difference</th></tr></thead>
                <tbody>{drift.differences.map(d => <tr key={d.path}><td className="mono small">{d.path}</td><td>{d.change === 'only-running' ? 'only in NexBridge' : d.change === 'only-repository' ? 'only in the repository' : 'different'}</td></tr>)}</tbody></table></div>
            </>
          )}
          {drift.pendingChanges > 0 && <div className="small muted">{drift.pendingChanges} saved change(s) are waiting to be committed.</div>}
        </div>
      )}
      <div className="card">
        <strong>History</strong>
        <div className="table-scroll"><table className="dense"><thead><tr><th>Commit</th><th>Author</th><th>When</th><th>Message</th></tr></thead>
          <tbody>{(log.data ?? []).map(c => <tr key={c.hash}><td className="mono small">{c.hash.slice(0, 10)}</td><td className="small">{c.email}</td><td className="small">{fmt(c.at)}</td><td className="small">{c.message}</td></tr>)}
            {log.data?.length === 0 && <tr><td colSpan={4} className="mb-empty">No commits yet.</td></tr>}</tbody></table></div>
      </div>
    </div>
  )
}
