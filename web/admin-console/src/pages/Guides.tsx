import { useEffect, useMemo, useState } from 'react'
import { api, type GuideSummary } from '../api'
import { ContentView } from '../components/MessageContent'
import { useAuth } from '../auth'
import { toast } from '../components/Toast'
import { ErrorText, Field, Modal, PageHead, fmt, useAsync } from '../ui'

interface Issue { level: string; error: boolean; code: number; implementationCode?: string | null; setId?: string; transactionControl?: string; segmentId: string; segmentPosition: number; elementPosition: number; componentPosition: number; elementRef: number; loopId?: string | null; loopPath?: string | null; ruleId?: string | null; pack?: string | null; source?: string | null; message: string; value?: string | null }
interface CheckResult { ok: boolean; parseError?: string; guides?: string[]; transactions?: number; issues?: Issue[]; ack?: string }
interface TreeNode { key: string; name: string; kind: 'loop' | 'segment'; usage: string; min: number; max: string; variant?: Record<string, string[]> | null; elements: { pos: number; sub: number; ref: number; name: string; usage: string; codes?: string[] | null; codeList?: string | null; check?: string | null; pattern?: string | null }[]; syntax: string[]; hl?: { level: string; parents: string[] } | null; items: TreeNode[] }
interface GuideDetail { summary: GuideSummary; codeLists: Record<string, string[]>; externalCodeLists: string[]; items: TreeNode[]; rules: { id: string; path: string; usage: string; text: string }[] }

interface EdiGuide { message: string; title: string; version: string; versions: string[]; source: string; covered: string[]; notCovered: string[]; id: string; groups: number; segments: number }
interface EdiCheck { valid: boolean; error?: string; plain: string[]; messages?: { reference: string; type: string; guide?: string | null; issues: { segmentPosition: number; segmentId: string; element: number; component: number; code: number; message: string; groupPath: string }[] }[]; ack?: string | null }
interface Overlay { id: string; name: string; guide: string; isaSender: string; isaReceiver: string; gsSender: string; gsReceiver: string; as2Id: string; content: string; version: number; enabled: boolean; updatedBy: string; updatedAt: string }
interface OverlayVersion { version: number; content: string; changedBy: string; changedAt: string }
const OVERLAY_TEMPLATE = `{
  "guide": "005010X222A1",
  "rules": [
    { "id": "PAYER.REF.G1", "path": "2000A/2000B/2300/REF*G1", "usage": "R", "text": "This payer needs the prior authorization number (REF*G1)." }
  ],
  "elements": [
    { "path": "2300/CLM/05-1", "codes": ["11", "22"], "text": "Office (11) and outpatient (22) claims only." }
  ],
  "codeLists": { }
}`
const USAGE: Record<string, string> = { R: 'Required', S: 'Situational', N: 'Not used' }

/** Implementation guides: what each covers, its loop tree and rules, and a checker for any file. */
export function Guides() {
  const list = useAsync(() => api<GuideSummary[]>('/api/x12/guides'), [])
  const [open, setOpen] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [guide, setGuide] = useState('auto')
  const [ack, setAck] = useState('auto')
  const [result, setResult] = useState<CheckResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [onlyErrors, setOnlyErrors] = useState(false)
  const overlays = useAsync(() => api<Overlay[]>('/api/x12/overlays'), [])
  const [overlayId, setOverlayId] = useState('')

  const edi = useAsync(() => api<EdiGuide[]>('/api/edifact/guides'), [])
  const isEdifact = /^\s*(UNA|UNB)/.test(text)
  async function check() {
    setErr(null); setBusy(true); setResult(null)
    if (isEdifact) {
      try {
        const r = await api<EdiCheck>('/api/edifact/check', { body: { text, ackKind: 'CONTRL' } })
        if (r.error) { setResult({ ok: false, parseError: r.error }); return }
        const msgIssues = (r.messages ?? []).flatMap(m => m.issues.map(i => ({ level: 'Segment', error: true, code: i.code, segmentId: i.segmentId, segmentPosition: i.segmentPosition, elementPosition: i.element, componentPosition: i.component, elementRef: 0, loopPath: i.groupPath, source: 'pack', message: i.message, transactionControl: m.reference })))
        const env = r.plain.filter(p => !p.startsWith('message ') || !p.includes(', segment #')).map(p => ({ level: 'Interchange', error: true, code: 0, segmentId: '', segmentPosition: 0, elementPosition: 0, componentPosition: 0, elementRef: 0, message: p }))
        setResult({ ok: r.valid, guides: [...new Set((r.messages ?? []).map(m => m.guide).filter(Boolean) as string[])], transactions: r.messages?.length ?? 0, issues: [...env, ...msgIssues], ack: r.ack ?? '' })
      } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
      return
    }
    try { setResult(await api<CheckResult>('/api/x12/guides/validate', { body: { content: text, guide, ackKind: ack, overlayId: overlayId || null } })) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  const issues = (result?.issues ?? []).filter(i => !onlyErrors || i.error)

  return (
    <>
      <PageHead title="Implementation guides" />
      <p className="muted small">Guides check what the X12 standard leaves open: which loop each segment belongs to, qualifiers, required and not-used items, code values and situational rules. Choose a guide on a channel's Filter &amp; transform tab (X12 EDI handling). Errors go back to the partner in the 999 (IK3/IK4).</p>
      <ErrorText error={list.error} />
      <div className="table-scroll" data-testid="guides-list">
        <table className="dense">
          <thead><tr><th>Guide</th><th>Set</th><th>Title</th><th>Version</th><th>Status</th><th className="num">Loops</th><th className="num">Rules</th><th>Used by</th><th></th></tr></thead>
          <tbody>{(list.data ?? []).map(g => (
            <tr key={g.set + ':' + g.id}>
              <td className="mono small">{g.guide}</td><td>{g.set}</td><td>{g.title}</td><td className="small">{g.version}</td>
              <td><span className={`pill ${g.status === 'active' ? 'good' : ''}`}>{g.status}</span></td>
              <td className="num">{g.loops}</td><td className="num">{g.rules}</td>
              <td className="small">{g.channels.length ? g.channels.join(', ') : <span className="muted">no channel</span>}</td>
              <td><button className="sm" onClick={() => setOpen(open === g.guide + '|' + g.set ? null : g.guide + '|' + g.set)}>{open === g.guide + '|' + g.set ? 'Close' : 'Details'}</button></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {open && <GuideView guide={open.split('|')[0]} set={open.split('|')[1]} />}
      <h3 style={{ marginTop: 14 }}>EDIFACT message guides</h3>
      <div className="table-scroll" data-testid="edifact-guides">
        <table className="dense">
          <thead><tr><th>Message</th><th>Title</th><th>Directories</th><th>Version</th><th className="num">Groups</th><th className="num">Segments</th><th>Covered</th></tr></thead>
          <tbody>{(edi.data ?? []).map(g => <tr key={g.id}>
            <td className="mono small">{g.message}</td><td>{g.title}</td><td className="small">{g.versions.join(', ')}</td><td className="small">{g.version}</td>
            <td className="num">{g.groups}</td><td className="num">{g.segments}</td>
            <td className="small" title={'Not covered: ' + g.notCovered.join('; ')}>{g.covered.slice(0, 2).join('; ')}…</td></tr>)}</tbody>
        </table>
      </div>
      <Overlays list={overlays.data ?? []} guides={[...new Set((list.data ?? []).map(g => g.guide))]} error={overlays.error} reload={overlays.reload} />

      <div className="card stack" style={{ marginTop: 14 }} data-testid="guide-check">
        <h3 style={{ margin: 0 }}>Check a file</h3>
        <textarea className="code" rows={8} value={text} onChange={e => setText(e.target.value)} placeholder="Paste an X12 or EDIFACT file (made-up or test data)" spellCheck={false} aria-label="X12 or EDIFACT file" />
        <div className="row">
          <input type="file" onChange={async e => { const f = e.target.files?.[0]; if (f) setText(await f.text()) }} aria-label="Choose a file" />
          <label className="small">Guide <select value={guide} onChange={e => setGuide(e.target.value)} aria-label="Guide">
            <option value="auto">Automatic (ST03 / GS08)</option>
            {(list.data ?? []).filter((g, i, a) => a.findIndex(x => x.id === g.id) === i).map(g => <option key={g.id} value={g.id}>{g.guide} {g.version}</option>)}
          </select></label>
          {(overlays.data ?? []).length > 0 && <label className="small">Partner overlay <select value={overlayId} onChange={e => setOverlayId(e.target.value)} aria-label="Partner overlay">
            <option value="">None</option>{overlays.data!.map(o => <option key={o.id} value={o.id}>{o.name} (v{o.version})</option>)}
          </select></label>}
          <label className="small">Answer with <select value={ack} onChange={e => setAck(e.target.value)} aria-label="Acknowledgment">
            <option value="auto">Automatic</option><option value="999">999</option><option value="997">997</option>
          </select></label>
          {isEdifact && <span className="small muted">EDIFACT: checked against the message guide, answered with a CONTRL</span>}
          <button className="primary" disabled={!text.trim() || busy} onClick={check}>{busy ? 'Checking…' : 'Check'}</button>
        </div>
        <ErrorText error={err} />
        {result?.parseError && <div className="error">Not a valid X12 file: {result.parseError}</div>}
        {result && !result.parseError && (
          <>
            <div className="row">
              <span className={`pill ${result.ok ? 'good' : 'bad'}`} data-testid="guide-verdict">{result.ok ? 'No errors' : `${result.issues!.filter(i => i.error).length} error(s)`}</span>
              <span className="small muted">{result.transactions} transaction(s) · {result.guides?.length ? 'checked with ' + result.guides.join(', ') : 'no guide matched: base X12 checks only'}</span>
              <span style={{ flex: 1 }} />
              <label className="check small"><input type="checkbox" checked={onlyErrors} onChange={e => setOnlyErrors(e.target.checked)} /> Errors only</label>
            </div>
            {issues.length > 0 && (
              <div className="table-scroll" style={{ maxHeight: 360 }} data-testid="guide-issues">
                <table className="dense">
                  <thead><tr><th></th><th>Where</th><th>Loop</th><th>Code</th><th>What is wrong</th><th>Rule</th></tr></thead>
                  <tbody>{issues.map((i, n) => (
                    <tr key={n}>
                      <td>{i.error ? <span className="pill bad sm">error</span> : <span className="pill warn sm">note</span>}</td>
                      <td className="mono small">{i.segmentId}{i.elementPosition ? String(i.elementPosition).padStart(2, '0') : ''}{i.componentPosition ? '-' + i.componentPosition : ''}{i.segmentPosition ? ` #${i.segmentPosition}` : ''}</td>
                      <td className="mono small">{i.loopPath ?? ''}</td>
                      <td className="mono small">{i.implementationCode ?? i.code}</td>
                      <td className="small">{i.message}</td>
                      <td className="small muted">{i.ruleId ?? (i.source === 'pack' ? 'guide' : i.source === 'overlay' ? 'partner' : 'X12')}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
            <details open={!result.ok}><summary>The acknowledgment it would send</summary><ContentView text={result.ack} name="acknowledgment" /></details>
          </>
        )}
      </div>
    </>
  )
}

function GuideView({ guide, set }: { guide: string; set: string }) {
  const d = useAsync(() => api<GuideDetail>(`/api/x12/guides/${encodeURIComponent(guide)}?set=${set}`), [guide, set])
  const [filter, setFilter] = useState('')
  const count = useMemo(() => { let n = 0; const walk = (t: TreeNode[]) => t.forEach(x => { n++; walk(x.items) }); walk(d.data?.items ?? []); return n }, [d.data])
  if (!d.data) return <ErrorText error={d.error} />
  const s = d.data.summary
  return (
    <div className="card stack" style={{ marginTop: 10 }} data-testid="guide-detail">
      <div><h3 style={{ margin: 0 }}>{s.title} <span className="muted small">{s.guide} · version {s.version}</span></h3><p className="small muted">{s.source}</p></div>
      <div className="grid2">
        <div><h4>Covered</h4><ul className="small">{s.covered.map(x => <li key={x}>{x}</li>)}</ul></div>
        <div><h4>Not covered</h4><ul className="small">{s.notCovered.map(x => <li key={x}>{x}</li>)}</ul>
          {d.data.externalCodeLists.length > 0 && <p className="small muted">Checked only when installed: {d.data.externalCodeLists.join(', ')}.</p>}</div>
      </div>
      <div className="row"><h4 style={{ margin: 0 }}>Structure</h4><span className="small muted">{count} loops and segments</span><input value={filter} onChange={e => setFilter(e.target.value)} placeholder="Find a loop or segment" aria-label="Find in the guide" style={{ maxWidth: 240 }} /></div>
      <div className="guide-tree">{d.data.items.map((n, i) => <TreeRow key={i} n={n} depth={0} filter={filter.trim().toUpperCase()} />)}</div>
      {d.data.rules.length > 0 && <>
        <h4>Situational rules</h4>
        <table className="dense"><thead><tr><th>Rule</th><th>Applies to</th><th>Usage</th><th>Meaning</th></tr></thead>
          <tbody>{d.data.rules.map(r => <tr key={r.id}><td className="mono small">{r.id}</td><td className="mono small">{r.path}</td><td className="small">{USAGE[r.usage]}</td><td className="small">{r.text}</td></tr>)}</tbody></table>
      </>}
    </div>
  )
}

function matches(n: TreeNode, f: string): boolean { return !f || n.key.toUpperCase().includes(f) || n.name.toUpperCase().includes(f) || n.items.some(x => matches(x, f)) }

function TreeRow({ n, depth, filter }: { n: TreeNode; depth: number; filter: string }) {
  const [open, setOpen] = useState(depth < 1)
  if (!matches(n, filter)) return null
  const shown = open || !!filter
  const variant = n.variant ? Object.entries(n.variant).map(([k, v]) => `${k}=${v.join('|')}`).join(' ') : ''
  return (
    <div>
      <div className={`gt-row ${n.kind}`} style={{ paddingLeft: depth * 18 }}>
        {n.kind === 'loop' ? <button type="button" className="mb-tw" onClick={() => setOpen(o => !o)} aria-label={shown ? 'Collapse' : 'Expand'}>{shown ? '▾' : '▸'}</button> : <span className="gt-dot">•</span>}
        <span className="mono gt-key">{n.kind === 'loop' ? 'Loop ' : ''}{n.key}</span>
        <span className="small">{n.name}</span>
        {variant && <span className="pill sm">{variant}</span>}
        <span className={`pill sm ${n.usage === 'R' ? 'good' : n.usage === 'N' ? 'bad' : ''}`}>{USAGE[n.usage]}</span>
        <span className="small muted">{n.max === '1' ? '' : `up to ${n.max}`}</span>
        {n.hl && <span className="small muted">HL level {n.hl.level}{n.hl.parents.length ? ` under ${n.hl.parents.join('/')}` : ''}</span>}
      </div>
      {n.kind === 'segment' && n.elements.length > 0 && shown && (
        <div className="gt-els" style={{ paddingLeft: depth * 18 + 26 }}>
          {n.elements.map((e, i) => <span key={i} className="small gt-el" title={e.codes?.join(', ') ?? e.codeList ?? e.pattern ?? ''}>
            <b className="mono">{n.key}{String(e.pos).padStart(2, '0')}{e.sub ? '-' + e.sub : ''}</b> {e.name} <span className="muted">({USAGE[e.usage]}{e.codes ? `, ${e.codes.length} code(s)` : e.codeList ? ', list ' + e.codeList : e.check ? ', ' + e.check : e.pattern ? ', pattern' : ''})</span></span>)}
        </div>
      )}
      {shown && n.items.map((x, i) => <TreeRow key={i} n={x} depth={depth + 1} filter={filter} />)}
    </div>
  )
}

/** Partner overlays: a payer's or partner's companion guide on top of a shipped guide. They can only make it stricter. */
function Overlays({ list, guides, error, reload }: { list: Overlay[]; guides: string[]; error: string | null; reload: () => void }) {
  const { can } = useAuth()
  const [edit, setEdit] = useState<Partial<Overlay> | null>(null)
  const [history, setHistory] = useState<Overlay | null>(null)
  const partner = (o: Overlay) => [o.isaSender && `ISA sender ${o.isaSender}`, o.isaReceiver && `ISA receiver ${o.isaReceiver}`, o.gsSender && `GS sender ${o.gsSender}`, o.gsReceiver && `GS receiver ${o.gsReceiver}`, o.as2Id && `AS2 ${o.as2Id}`].filter(Boolean).join(', ')
  return (
    <div className="card stack" style={{ marginTop: 14 }} data-testid="overlays">
      <div className="row between"><h3 style={{ margin: 0 }}>Partner overlays</h3>
        {can('Admin') && <button onClick={() => setEdit({ guide: guides.includes('005010X222A1') ? '005010X222A1' : guides[0], content: OVERLAY_TEMPLATE, enabled: true })}>New overlay</button>}</div>
      <p className="small muted">A payer's or partner's companion guide: extra required segments, fewer allowed codes, stricter formats. Applied when a file's ISA or GS ids (or the AS2 id) match. An overlay cannot loosen the guide. Errors it finds are marked "partner".</p>
      <ErrorText error={error} />
      {list.length === 0 ? <p className="small muted">No overlays yet.</p> : (
        <table className="dense"><thead><tr><th>Name</th><th>Guide</th><th>Partner</th><th>Version</th><th>Status</th><th>Changed</th><th></th></tr></thead>
          <tbody>{list.map(o => <tr key={o.id}>
            <td>{o.name}</td><td className="mono small">{o.guide}</td><td className="small">{partner(o)}</td><td className="num">v{o.version}</td>
            <td><span className={`pill sm ${o.enabled ? 'good' : ''}`}>{o.enabled ? 'on' : 'off'}</span></td>
            <td className="small muted">{fmt(o.updatedAt)} {o.updatedBy}</td>
            <td className="row">{can('Admin') && <button className="sm" onClick={() => setEdit(o)}>Edit</button>}<button className="sm" onClick={() => setHistory(o)}>History</button>
              {can('Admin') && <button className="sm danger" onClick={async () => { if (confirm(`Delete overlay ${o.name}?`)) { await api(`/api/x12/overlays/${o.id}`, { method: 'DELETE' }); toast.success('Overlay deleted.'); reload() } }}>Delete</button>}</td>
          </tr>)}</tbody></table>
      )}
      {edit && <OverlayForm initial={edit} guides={guides} onClose={() => setEdit(null)} onDone={() => { setEdit(null); reload() }} />}
      {history && <OverlayHistory o={history} onClose={() => setHistory(null)} />}
    </div>
  )
}

function OverlayForm({ initial, guides, onClose, onDone }: { initial: Partial<Overlay>; guides: string[]; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState<Partial<Overlay>>(initial)
  const [problems, setProblems] = useState<string[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  // checked while typing, so loosening is visible before saving
  useEffect(() => {
    const t = setTimeout(() => {
      api<{ ok: boolean; problems: string[] }>('/api/x12/overlays/check', { body: { guide: f.guide, content: f.content ?? '' } }).then(r => setProblems(r.problems)).catch(() => setProblems(null))
    }, 400)
    return () => clearTimeout(t)
  }, [f.guide, f.content])
  async function save() {
    setError(null)
    try {
      const body = { ...f }
      if (initial.id) await api(`/api/x12/overlays/${initial.id}`, { method: 'PUT', body }); else await api('/api/x12/overlays', { body })
      toast.success('Overlay saved. Channels use it within 15 seconds.'); onDone()
    } catch (e) { setError((e as Error).message) }
  }
  const set = (p: Partial<Overlay>) => setF({ ...f, ...p })
  return (
    <Modal title={initial.id ? `Edit overlay ${initial.name}` : 'New partner overlay'} onClose={onClose} wide>
      <div className="stack" data-testid="overlay-form">
        <div className="grid2">
          <Field label="Name *"><input value={f.name ?? ''} onChange={e => set({ name: e.target.value })} placeholder="Payer ABC companion guide" /></Field>
          <Field label="Guide"><select value={f.guide} onChange={e => set({ guide: e.target.value })}>{guides.map(g => <option key={g}>{g}</option>)}</select></Field>
          <Field label="ISA sender (ISA06)"><input value={f.isaSender ?? ''} onChange={e => set({ isaSender: e.target.value })} /></Field>
          <Field label="ISA receiver (ISA08)"><input value={f.isaReceiver ?? ''} onChange={e => set({ isaReceiver: e.target.value })} /></Field>
          <Field label="GS sender (GS02)"><input value={f.gsSender ?? ''} onChange={e => set({ gsSender: e.target.value })} /></Field>
          <Field label="GS receiver (GS03)"><input value={f.gsReceiver ?? ''} onChange={e => set({ gsReceiver: e.target.value })} /></Field>
          <Field label="AS2 id" help="Files received over AS2 from this id."><input value={f.as2Id ?? ''} onChange={e => set({ as2Id: e.target.value })} /></Field>
          <Field label="Status"><label className="check"><input type="checkbox" checked={!!f.enabled} onChange={e => set({ enabled: e.target.checked })} /> Switched on</label></Field>
        </div>
        <Field label="Overlay" help="rules: required (R) or not used (N), with an optional when; a path may name a qualifier such as REF*G1. elements: path like 2300/CLM/05-1 with codes, pattern, minLength, maxLength, check or usage. codeLists: shorter versions of the guide's lists.">
          <textarea className="code" rows={14} value={f.content ?? ''} onChange={e => set({ content: e.target.value })} spellCheck={false} aria-label="Overlay JSON" />
        </Field>
        {problems && (problems.length === 0
          ? <div className="small good-text" data-testid="overlay-ok">The overlay only tightens {f.guide}.</div>
          : <div className="error" data-testid="overlay-problems"><strong>Cannot be saved</strong><ul>{problems.map((p, i) => <li key={i}>{p}</li>)}</ul></div>)}
        <ErrorText error={error} />
        <div><button className="primary" disabled={!f.name || (problems?.length ?? 0) > 0} onClick={save}>Save</button></div>
      </div>
    </Modal>
  )
}

function OverlayHistory({ o, onClose }: { o: Overlay; onClose: () => void }) {
  const d = useAsync(() => api<{ versions: OverlayVersion[] }>(`/api/x12/overlays/${o.id}`), [o.id])
  const [a, setA] = useState<number | null>(null)
  const versions = d.data?.versions ?? []
  const newest = versions[0]
  const older = versions.find(v => v.version === (a ?? versions[1]?.version))
  return (
    <Modal title={`History of ${o.name}`} onClose={onClose} wide>
      <ErrorText error={d.error} />
      {versions.length < 2 ? <p className="small muted">Only one version so far.</p> : <>
        <div className="row small">Compare v{newest.version} with <select value={older?.version} onChange={e => setA(Number(e.target.value))}>{versions.slice(1).map(v => <option key={v.version} value={v.version}>v{v.version} ({fmt(v.changedAt)} {v.changedBy})</option>)}</select></div>
        <LineDiff a={older?.content ?? ''} b={newest.content} />
      </>}
    </Modal>
  )
}

/** A simple line diff (longest common subsequence), enough for overlay JSON. */
function LineDiff({ a, b }: { a: string; b: string }) {
  const rows = useMemo(() => {
    const x = a.split('\n'), y = b.split('\n')
    const L = Array.from({ length: x.length + 1 }, () => new Array<number>(y.length + 1).fill(0))
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) L[i][j] = x[i] === y[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1])
    const out: { k: ' ' | '-' | '+'; t: string }[] = []
    let i = 0, j = 0
    while (i < x.length && j < y.length) { if (x[i] === y[j]) { out.push({ k: ' ', t: x[i] }); i++; j++ } else if (L[i + 1][j] >= L[i][j + 1]) out.push({ k: '-', t: x[i++] }); else out.push({ k: '+', t: y[j++] }) }
    while (i < x.length) out.push({ k: '-', t: x[i++] })
    while (j < y.length) out.push({ k: '+', t: y[j++] })
    return out
  }, [a, b])
  return <pre className="mail-preview" data-testid="overlay-diff">{rows.map((r, n) => <div key={n} style={{ background: r.k === '+' ? '#e7f6ec' : r.k === '-' ? '#fdeceb' : undefined }}>{r.k} {r.t}</div>)}</pre>
}
