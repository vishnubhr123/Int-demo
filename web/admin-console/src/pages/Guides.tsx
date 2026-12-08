import { useMemo, useState } from 'react'
import { api, type GuideSummary } from '../api'
import { ContentView } from '../components/MessageContent'
import { ErrorText, PageHead, useAsync } from '../ui'

interface Issue { level: string; error: boolean; code: number; implementationCode?: string | null; setId?: string; transactionControl?: string; segmentId: string; segmentPosition: number; elementPosition: number; componentPosition: number; elementRef: number; loopId?: string | null; loopPath?: string | null; ruleId?: string | null; pack?: string | null; source?: string | null; message: string; value?: string | null }
interface CheckResult { ok: boolean; parseError?: string; guides?: string[]; transactions?: number; issues?: Issue[]; ack?: string }
interface TreeNode { key: string; name: string; kind: 'loop' | 'segment'; usage: string; min: number; max: string; variant?: Record<string, string[]> | null; elements: { pos: number; sub: number; ref: number; name: string; usage: string; codes?: string[] | null; codeList?: string | null; check?: string | null; pattern?: string | null }[]; syntax: string[]; hl?: { level: string; parents: string[] } | null; items: TreeNode[] }
interface GuideDetail { summary: GuideSummary; codeLists: Record<string, string[]>; externalCodeLists: string[]; items: TreeNode[]; rules: { id: string; path: string; usage: string; text: string }[] }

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

  async function check() {
    setErr(null); setBusy(true); setResult(null)
    try { setResult(await api<CheckResult>('/api/x12/guides/validate', { body: { content: text, guide, ackKind: ack } })) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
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
            <tr key={g.id}>
              <td className="mono small">{g.guide}</td><td>{g.set}</td><td>{g.title}</td><td className="small">{g.version}</td>
              <td><span className={`pill ${g.status === 'active' ? 'good' : ''}`}>{g.status}</span></td>
              <td className="num">{g.loops}</td><td className="num">{g.rules}</td>
              <td className="small">{g.channels.length ? g.channels.join(', ') : <span className="muted">no channel</span>}</td>
              <td><button className="sm" onClick={() => setOpen(open === g.guide ? null : g.guide)}>{open === g.guide ? 'Close' : 'Details'}</button></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {open && <GuideView guide={open} />}

      <div className="card stack" style={{ marginTop: 14 }} data-testid="guide-check">
        <h3 style={{ margin: 0 }}>Check a file</h3>
        <textarea className="code" rows={8} value={text} onChange={e => setText(e.target.value)} placeholder="Paste an X12 file (made-up or test data)" spellCheck={false} aria-label="X12 file" />
        <div className="row">
          <input type="file" onChange={async e => { const f = e.target.files?.[0]; if (f) setText(await f.text()) }} aria-label="Choose a file" />
          <label className="small">Guide <select value={guide} onChange={e => setGuide(e.target.value)} aria-label="Guide">
            <option value="auto">Automatic (ST03 / GS08)</option>
            {(list.data ?? []).map(g => <option key={g.id} value={g.id}>{g.guide} {g.version}</option>)}
          </select></label>
          <label className="small">Answer with <select value={ack} onChange={e => setAck(e.target.value)} aria-label="Acknowledgment">
            <option value="auto">Automatic</option><option value="999">999</option><option value="997">997</option>
          </select></label>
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

function GuideView({ guide }: { guide: string }) {
  const d = useAsync(() => api<GuideDetail>(`/api/x12/guides/${encodeURIComponent(guide)}`), [guide])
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
