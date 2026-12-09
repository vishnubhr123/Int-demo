import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  api, emptyMapping, type FieldNode, type Link, type MappingCatalog, type MappingDef, type MappingSummary,
} from '../api'
import { useAuth } from '../auth'
import { toast } from '../components/Toast'
import { Badge, ErrorText, Field, Modal, fmt, useAsync } from '../ui'
import { LinkEditor } from '../studio/LinkEditor'
import { Lookups, Setup } from '../studio/Setup'
import { Tree, leavesOf } from '../studio/Tree'

type Tab = 'setup' | 'map' | 'lookups' | 'test' | 'review'
interface OpsResult { definition: MappingDef; links: Link[]; problems: string[] }
interface Seg { id: string; x1: number; y1: number; x2: number; y2: number; clipped: boolean }
interface Suggestion { sourcePath: string; targetPath: string; confidence: number; reason: string; origin: string; steps: { op: string; args: Record<string, string> }[] }
interface SuggestResult { suggestions: Suggestion[]; preview?: string; warnings: string[]; usedAi: boolean }
interface RunResult { ok: boolean; output?: string; error?: string; warnings?: string[]; inputDocuments?: number; truncated?: boolean }
interface TestRow { id: string; name: string; input: string; expected?: string | null }
interface TestOutcome { id: string; name: string; passed: boolean; error?: string; actual?: string; expected?: string }
interface Version { revision: number; changedBy: string; note: string; changedAt: string; definition: MappingDef }
interface CheckResult { valid: boolean; plain: string[] }

const stripSamples = (d: MappingDef): MappingDef => ({ ...d, sourceSample: null, targetSample: null })

export function MappingStudio() {
  const { id } = useParams()
  const isNew = !id || id === 'new'
  const nav = useNavigate()
  const { can } = useAuth()
  const catalog = useAsync(() => api<MappingCatalog>('/api/mapping/catalog'), [])
  const templates = useAsync(() => (isNew ? api<{ key: string; name: string; description: string; sourceFormat: string; targetFormat: string }[]>('/api/mapping/templates') : Promise.resolve([])), [isNew])

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [def, setDefState] = useState<MappingDef>(emptyMapping())
  const [links, setLinks] = useState<Link[]>([])
  const [meta, setMeta] = useState<MappingSummary | null>(null)
  const [tab, setTab] = useState<Tab>('setup')
  const [sourceTree, setSourceTree] = useState<FieldNode | null>(null)
  const [targetTree, setTargetTree] = useState<FieldNode | null>(null)
  const [readInfo, setReadInfo] = useState<string | null>(null)
  const [readError, setReadError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [loaded, setLoaded] = useState(isNew)
  const [pending, setPending] = useState<string | null>(null)
  const [selId, setSelId] = useState<string | null>(null)
  const [filterS, setFilterS] = useState('')
  const [filterT, setFilterT] = useState('')
  const [suggest, setSuggest] = useState<SuggestResult | null>(null)
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState(false)

  const canEdit = can('Editor')
  const setDef = (d: MappingDef) => { setDefState(d); setDirty(true) }

  // ---------- loading ----------
  const readSamples = useCallback(async (d: MappingDef) => {
    setReadError(null); setReadInfo(null)
    const parts: string[] = []
    try {
      if (d.sourceSample) {
        const r = await api<{ tree: FieldNode; documents: number }>('/api/mappings/inspect', { body: { format: d.sourceFormat, text: d.sourceSample, options: d.source } })
        setSourceTree(r.tree); parts.push(`${r.documents} record(s) found in the source sample`)
      } else setSourceTree(null)
    } catch (e) { setSourceTree(null); setReadError('Source sample: ' + (e as Error).message) }
    try {
      if (d.targetSample) {
        const r = await api<{ tree: FieldNode }>('/api/mappings/inspect', { body: { format: d.targetFormat, text: d.targetSample, options: d.target } })
        setTargetTree(r.tree)
      } else if (d.targetFormat === 'x12' && d.target.setId) {
        const r = await api<{ tree: FieldNode }>('/api/mappings/inspect', { body: { format: 'x12', setId: d.target.setId } })
        setTargetTree(r.tree); parts.push(`using the fields of X12 ${d.target.setId}`)
      } else setTargetTree(null)
    } catch (e) { setTargetTree(null); setReadError(prev => (prev ? prev + ' ' : '') + 'Target: ' + (e as Error).message) }
    if (parts.length) setReadInfo(parts.join('. ') + '.')
  }, [])

  useEffect(() => {
    if (isNew) return
    api<MappingSummary>(`/api/mappings/${id}`).then(async m => {
      const d = { ...emptyMapping(), ...m.definition!, source: { ...emptyMapping().source, ...m.definition!.source }, target: { ...emptyMapping().target, ...m.definition!.target } }
      setName(m.name); setDescription(m.description); setDefState(d); setMeta(m); setLoaded(true)
      const r = await api<{ links: Link[] }>('/api/mappings/ops/links', { body: { definition: stripSamples(d) } })
      setLinks(r.links)
      await readSamples(d)
      if (d.sourceSample) setTab('map')
    }).catch(e => setError(e.message))
  }, [id, isNew, readSamples])

  const partnerList = useAsync(() => (isNew ? api<{ id: string; name: string; format: string }[]>('/api/partners') : Promise.resolve([])), [isNew])
  const [pFrom, setPFrom] = useState('')
  const [pTo, setPTo] = useState('')
  const [pReport, setPReport] = useState<string | null>(null)
  async function buildFromPartners() {
    setError(null); setPReport(null)
    try {
      const b = await api<{ name: string; description: string; definition: MappingDef; linked: { key: string }[]; notInSender: string[]; notInReceiver: string[] }>('/api/partners/build-mapping', { body: { fromId: pFrom, toId: pTo } })
      const d = { ...emptyMapping(), ...b.definition, source: { ...emptyMapping().source, ...b.definition.source }, target: { ...emptyMapping().target, ...b.definition.target } }
      setName(b.name); setDescription(b.description); setDefState(d); setDirty(true)
      const r = await api<{ links: Link[] }>('/api/mappings/ops/links', { body: { definition: stripSamples(d) } })
      setLinks(r.links)
      await readSamples(d)
      const miss = [b.notInReceiver.length ? `Not wanted by the receiver: ${b.notInReceiver.join(', ')}.` : '', b.notInSender.length ? `Receiver needs but sender has no rule for: ${b.notInSender.join(', ')}.` : ''].filter(Boolean).join(' ')
      setPReport(`${b.linked.length} field(s) connected: ${b.linked.map(l => l.key).join(', ') || 'none'}. ${miss}`)
      setTab('map')
      toast.info('Built from the two partners. Check the lines, try it on the Test tab, then save.')
    } catch (e) { setError((e as Error).message) }
  }
  async function applyTemplate(key: string) {
    setError(null)
    try {
      const tpl = await api<{ name: string; description: string; definition: MappingDef }>(`/api/mapping/templates/${key}`)
      const d = { ...emptyMapping(), ...tpl.definition, source: { ...emptyMapping().source, ...tpl.definition.source }, target: { ...emptyMapping().target, ...tpl.definition.target } }
      setName(tpl.name); setDescription(tpl.description); setDefState(d); setDirty(true)
      const r = await api<{ links: Link[] }>('/api/mappings/ops/links', { body: { definition: stripSamples(d) } })
      setLinks(r.links)
      await readSamples(d)
      setTab('map')
      toast.info('Template loaded. Change what you need, try it on the Test tab, then save.')
    } catch (e) { setError((e as Error).message) }
  }

  // ---------- operations on lines ----------
  async function ops(kind: string, body: object): Promise<OpsResult | undefined> {
    setError(null)
    try {
      const r = await api<OpsResult>(`/api/mappings/ops/${kind}`, { body: { definition: stripSamples(def), ...body } })
      setDefState({ ...r.definition, sourceSample: def.sourceSample, targetSample: def.targetSample })
      setLinks(r.links); setDirty(true)
      return r
    } catch (e) { setError((e as Error).message) }
  }
  const blank = (p: Partial<Link>): Link => ({ id: '', sources: [], target: '', join: '', steps: [], summary: '', ...p })
  const addLink = async (from: string, to: string) => {
    if (!from || !to) return
    const r = await ops('add', { link: blank({ sources: [from], target: to }) })
    if (r) setSelId(r.links[r.links.length - 1]?.id ?? null)
  }
  const addFixed = async (to: string) => {
    const v = prompt('Fixed value for this field (the same on every record):')
    if (v !== null) await ops('add', { link: blank({ target: to, constant: v }) })
  }

  const sourceMapped = new Set(links.flatMap(l => l.sources))
  const targetMapped = new Set(links.map(l => l.target))
  const sourceLeaves = leavesOf(sourceTree).map(n => ({ path: n.path, label: `${n.label ?? n.name} (${n.path})` }))
  const selected = links.find(l => l.id === selId) ?? null

  // ---------- line drawing ----------
  const wrap = useRef<HTMLDivElement>(null)
  const lp = useRef<HTMLDivElement>(null)
  const rp = useRef<HTMLDivElement>(null)
  const [geo, setGeo] = useState<Seg[]>([])
  const [tick, setTick] = useState(0)
  const bump = useCallback(() => setTick(t => t + 1), [])
  useEffect(() => { window.addEventListener('resize', bump); return () => window.removeEventListener('resize', bump) }, [bump])

  useLayoutEffect(() => {
    if (tab !== 'map' || !wrap.current || !lp.current || !rp.current) return
    const w = wrap.current.getBoundingClientRect()
    const L = lp.current.getBoundingClientRect()
    const R = rp.current.getBoundingClientRect()
    const index = (pane: HTMLElement) => { const m = new Map<string, HTMLElement>(); pane.querySelectorAll<HTMLElement>('[data-path]').forEach(el => m.set(el.dataset.path!, el)); return m }
    const find = (m: Map<string, HTMLElement>, path: string) => {
      let p = path
      while (p) {
        const el = m.get(p); if (el) return el
        const i = Math.max(p.lastIndexOf('.'), p.lastIndexOf('[]'))
        if (i < 0) break
        p = p.slice(0, i)
      }
      return null
    }
    const sm = index(lp.current), tm = index(rp.current)
    const clamp = (y: number, top: number, bottom: number) => Math.min(Math.max(y, top + 10), bottom - 10)
    const out: Seg[] = []
    for (const l of links) {
      const t = find(tm, l.target)
      if (!t) continue
      for (const s of l.sources.filter(x => !x.startsWith('$'))) {
        const e = find(sm, s)
        if (!e) continue
        const ey = e.getBoundingClientRect(); const ty = t.getBoundingClientRect()
        const y1raw = ey.top + ey.height / 2 - w.top, y2raw = ty.top + ty.height / 2 - w.top
        const y1 = clamp(y1raw, L.top - w.top, L.bottom - w.top), y2 = clamp(y2raw, R.top - w.top, R.bottom - w.top)
        out.push({ id: l.id, x1: L.right - w.left, y1, x2: R.left - w.left, y2, clipped: y1 !== y1raw || y2 !== y2raw })
      }
    }
    setGeo(prev => (JSON.stringify(prev) === JSON.stringify(out) ? prev : out))
  }, [tab, links, sourceTree, targetTree, tick, filterS, filterT, selId])

  // ---------- save and workflow ----------
  async function save(): Promise<string | null> {
    setError(null); setNotice(null)
    if (!name.trim()) { setError('Give the mapping a name first.'); return null }
    try {
      if (isNew) {
        const m = await api<MappingSummary>('/api/mappings', { body: { name, description, definition: def } })
        setDirty(false); nav(`/mappings/${m.id}`, { replace: true }); return m.id
      }
      const m = await api<MappingSummary>(`/api/mappings/${id}`, { method: 'PUT', body: { name, description, definition: def } })
      setMeta(m); setDirty(false); setNotice('Saved. This is a draft: channels keep using the published version until you publish.')
      return m.id
    } catch (e) { setError((e as Error).message); return null }
  }

  async function workflow(kind: 'submit' | 'publish' | 'reject') {
    setError(null); setNotice(null); setBusy(true)
    try {
      if (dirty) { const ok = await save(); if (!ok) return }
      const body = kind === 'reject' ? { note: prompt('What should be changed?') ?? '' } : undefined
      const m = await api<MappingSummary>(`/api/mappings/${id}/${kind}`, { method: 'POST', body: body ?? {} })
      setMeta(m)
      setNotice(kind === 'submit' ? 'Sent for review.' : kind === 'publish' ? `Published as version ${m.publishedRevision}. Channels now use it.` : 'Returned for changes.')
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  async function runSuggest() {
    setError(null); setBusy(true)
    try {
      const r = await api<SuggestResult>('/api/mappings/suggest', {
        body: { definition: stripSamples(def), sourceText: def.sourceSample, targetText: def.targetSample, targetSetId: def.target.setId },
      })
      setSuggest(r); setPicked(new Set(r.suggestions.map((s, i) => (s.confidence >= 0.6 ? i : -1)).filter(i => i >= 0)))
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  async function applySuggestions() {
    if (!suggest) return
    const pairs = suggest.suggestions.filter((_, i) => picked.has(i)).map(s => ({ source: s.sourcePath, target: s.targetPath, steps: s.steps }))
    await ops('add-many', { pairs })
    setSuggest(null)
  }

  if (!loaded || !catalog.data) return error ? <div className="error">{error}</div> : <p className="muted">Loading…</p>
  const cat = catalog.data
  const status = meta?.status ?? 'DRAFT'
  const tabs: [Tab, string][] = [['setup', '1. Setup'], ['map', '2. Connect fields'], ['lookups', 'Lookup tables'], ['test', '3. Test'], ['review', '4. Review & publish']]

  return (
    <>
      <div className="row between">
        <h2>{isNew ? 'New mapping' : name} {meta && <Badge status={status === 'PUBLISHED' ? 'DEPLOYED' : status === 'IN_REVIEW' ? 'QUEUED' : 'DRAFT'} />} <span className="small muted">{status.replace('_', ' ')}{meta?.publishedRevision ? ` · live version ${meta.publishedRevision}` : ''}</span></h2>
        <div className="row">
          {canEdit && <button className="primary" onClick={save} disabled={!dirty && !isNew}>Save{dirty ? ' *' : ''}</button>}
        </div>
      </div>
      {meta?.reviewNote && <div className="error">Returned for changes: {meta.reviewNote}</div>}
      <ErrorText error={error} />
      {notice && <div className="notice">{notice}</div>}
      <div className="tabs">{tabs.map(([k, l]) => <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>

      {tab === 'setup' && (
        <>
          {isNew && (templates.data?.length ?? 0) > 0 && (
            <div className="card stack" style={{ marginBottom: 12 }}>
              <strong>Start from a ready-made mapping</strong>
              <div className="grid2">
                {templates.data!.map(x => (
                  <button key={x.key} className="tpl" onClick={() => applyTemplate(x.key)}>
                    <span><strong>{x.name}</strong><span className="small muted" style={{ display: 'block', fontWeight: 400 }}>{x.description}</span></span>
                  </button>
                ))}
              </div>
              <span className="small muted">Or build your own below.</span>
            </div>
          )}
          {isNew && (partnerList.data?.length ?? 0) > 1 && (
            <div className="card stack" style={{ marginBottom: 12 }} data-testid="partner-builder">
              <strong>Start from two partners</strong>
              <span className="small muted">Pick who sends the file and who receives it. Fields both partners have a rule for, like SKU, are connected for you.</span>
              <div className="row">
                <select value={pFrom} onChange={e => setPFrom(e.target.value)} aria-label="From partner"><option value="">From…</option>{partnerList.data!.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                <select value={pTo} onChange={e => setPTo(e.target.value)} aria-label="To partner"><option value="">To…</option>{partnerList.data!.filter(p => p.id !== pFrom).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                <button className="primary" disabled={!pFrom || !pTo} onClick={buildFromPartners} data-testid="partner-build">Build mapping</button>
              </div>
              {pReport && <span className="small">{pReport}</span>}
            </div>
          )}
          <div className="card stack" style={{ marginBottom: 12 }}>
            <div className="grid2">
              <Field label="Mapping name *"><input value={name} onChange={e => { setName(e.target.value); setDirty(true) }} maxLength={100} /></Field>
              <Field label="What is it for?"><input value={description} onChange={e => { setDescription(e.target.value); setDirty(true) }} /></Field>
            </div>
          </div>
          <Setup def={def} catalog={cat} disabled={!canEdit} sourceText={def.sourceSample ?? ''} targetText={def.targetSample ?? ''}
            onDef={setDef} onSource={t => setDef({ ...def, sourceSample: t })} onTarget={t => setDef({ ...def, targetSample: t })}
            onRead={async () => { await readSamples(def); setTab('map') }} info={readInfo} error={readError} />
        </>
      )}

      {tab === 'map' && (
        <>
          <div className="row between">
            <p className="muted" style={{ margin: 0 }}>Drag a field from the left onto a field on the right, or click one on each side. Click a line to change how it works.</p>
            {canEdit && <button onClick={runSuggest} disabled={busy || !sourceTree || !targetTree}>Suggest matches</button>}
          </div>
          {readError && <div className="error">{readError}</div>}
          <div className="mapper-heads">
            <input placeholder="Search incoming fields" value={filterS} onChange={e => setFilterS(e.target.value)} />
            <span />
            <input placeholder="Search outgoing fields" value={filterT} onChange={e => setFilterT(e.target.value)} />
          </div>
          <div className="mapper" ref={wrap}>
            <div className="pane" ref={lp} onScroll={bump}>
              <Tree root={sourceTree} side="source" mapped={sourceMapped} pending={pending} filter={filterS} onLayout={bump}
                onPick={p => canEdit && setPending(pending === p ? null : p)} onDropOn={() => {}} />
            </div>
            <div className="gap" />
            <div className="pane" ref={rp} onScroll={bump}>
              <Tree root={targetTree} side="target" mapped={targetMapped} pending={null} filter={filterT} onLayout={bump}
                onPick={p => {
                  if (!canEdit) return
                  if (pending) { addLink(pending, p); setPending(null) }
                  else { const l = links.find(x => x.target === p); if (l) setSelId(l.id) }
                }}
                onDropOn={(from, to) => canEdit && addLink(from, to)}
                onFixed={canEdit ? addFixed : undefined} />
            </div>
            <svg className="lines" aria-hidden="true">
              {geo.map((g, i) => (
                <path key={i} d={`M ${g.x1} ${g.y1} C ${g.x1 + 70} ${g.y1}, ${g.x2 - 70} ${g.y2}, ${g.x2} ${g.y2}`}
                  className={`${g.id === selId ? 'sel' : ''} ${g.clipped ? 'clip' : ''}`} onClick={() => setSelId(g.id)} />
              ))}
            </svg>
          </div>
          <p className="small muted">{links.length} line(s). {leavesOf(targetTree).filter(t => t.required && !targetMapped.has(t.path)).length > 0 &&
            `Required fields not yet filled: ${leavesOf(targetTree).filter(t => t.required && !targetMapped.has(t.path)).length} (marked with *).`}</p>
          {selected
            ? <LinkEditor key={selected.id + selected.summary} link={selected} catalog={cat} sourceLeaves={sourceLeaves} lookups={Object.keys(def.lookups)} canEdit={canEdit}
                onSave={async l => { await ops('update', { id: selected.id, link: l }) }}
                onRemove={async () => { await ops('remove', { id: selected.id }); setSelId(null) }}
                onClose={() => setSelId(null)} />
            : links.length > 0 && (
              <table>
                <thead><tr><th>All lines (click to edit)</th></tr></thead>
                <tbody>{links.map(l => <tr key={l.id} className="click" onClick={() => setSelId(l.id)}><td className="small">{l.summary}</td></tr>)}</tbody>
              </table>
            )}
        </>
      )}

      {tab === 'lookups' && <Lookups def={def} disabled={!canEdit} onDef={setDef} />}

      {tab === 'test' && <TestTab def={def} id={isNew ? null : id!} canEdit={canEdit} dirty={dirty} />}

      {tab === 'review' && (
        <ReviewTab def={def} meta={meta} id={isNew ? null : id!} status={status} busy={busy} dirty={dirty} canEdit={canEdit} isAdmin={can('Admin')}
          onWorkflow={workflow} onRestore={async d => {
            const merged = { ...d, sourceSample: def.sourceSample, targetSample: def.targetSample }
            setDef(merged)
            const r = await api<{ links: Link[] }>('/api/mappings/ops/links', { body: { definition: stripSamples(merged) } })
            setLinks(r.links); setTab('map'); setNotice('Older version loaded. Save to keep it.')
          }} />
      )}

      {suggest && (
        <Modal title="Suggested matches" onClose={() => setSuggest(null)} wide>
          <p className="muted">{suggest.usedAi ? 'Suggestions combine field names with the AI assistant.' : 'Suggestions are based on field names and example values.'} Tick the ones that are right. Nothing is added until you press the button.</p>
          {suggest.warnings.map((w, i) => <div key={i} className="notice">{w}</div>)}
          <table>
            <thead><tr><th></th><th>Incoming</th><th>Outgoing</th><th>Confidence</th><th>Why</th></tr></thead>
            <tbody>
              {suggest.suggestions.map((s, i) => (
                <tr key={i}>
                  <td><input type="checkbox" checked={picked.has(i)} onChange={e => setPicked(p => { const n = new Set(p); e.target.checked ? n.add(i) : n.delete(i); return n })} /></td>
                  <td className="small">{s.sourcePath}</td><td className="small">{s.targetPath}</td>
                  <td>{Math.round(s.confidence * 100)}%</td><td className="small">{s.origin === 'ai' ? 'AI: ' : ''}{s.reason}</td>
                </tr>
              ))}
              {suggest.suggestions.length === 0 && <tr><td colSpan={5} className="muted">No confident matches. Connect the fields by hand.</td></tr>}
            </tbody>
          </table>
          {suggest.preview && <details><summary>Preview with these matches</summary><pre className="log tall">{suggest.preview}</pre></details>}
          <div className="row"><button className="primary" onClick={applySuggestions} disabled={picked.size === 0}>Add {picked.size} line(s)</button><button onClick={() => setSuggest(null)}>Cancel</button></div>
        </Modal>
      )}
    </>
  )
}

// ---------------- test tab ----------------
function TestTab({ def, id, canEdit, dirty }: { def: MappingDef; id: string | null; canEdit: boolean; dirty: boolean }) {
  const [input, setInput] = useState(def.sourceSample ?? '')
  const [run, setRun] = useState<RunResult | null>(null)
  const [check, setCheck] = useState<CheckResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [outcomes, setOutcomes] = useState<TestOutcome[] | null>(null)
  const tests = useAsync(() => (id ? api<TestRow[]>(`/api/mappings/${id}/tests`) : Promise.resolve([])), [id, outcomes?.length])

  async function preview() {
    setError(null); setCheck(null); setRun(null)
    try {
      const r = await api<RunResult>('/api/mappings/run', { body: { definition: stripSamples(def), input } })
      setRun(r)
      if (r.ok && def.targetFormat === 'x12' && r.output) setCheck(await api<CheckResult>('/api/x12/check', { body: { text: r.output } }))
    } catch (e) { setError((e as Error).message) }
  }
  async function saveAsTest() {
    if (!id) { setError('Save the mapping first.'); return }
    const n = prompt('Name this test (for example "Invoice with two lines")')
    if (!n) return
    try { await api(`/api/mappings/${id}/tests`, { body: { name: n, input, expected: run?.ok ? run.output : null } }); setOutcomes(null); tests.reload() } catch (e) { setError((e as Error).message) }
  }
  async function runAll() {
    setError(null)
    try { setOutcomes(await api<TestOutcome[]>(`/api/mappings/${id}/tests/run`, { method: 'POST', body: {} })) } catch (e) { setError((e as Error).message) }
  }

  return (
    <div className="stack">
      <ErrorText error={error} />
      <div className="grid2">
        <div className="card stack">
          <Field label="Sample to try"><textarea className="code" rows={14} value={input} onChange={e => setInput(e.target.value)} spellCheck={false} /></Field>
          <div className="row"><button className="primary" onClick={preview}>Try it</button><button onClick={() => setInput(def.sourceSample ?? '')}>Use the setup sample</button></div>
        </div>
        <div className="card stack">
          <strong>Result {run?.inputDocuments != null && <span className="small muted">({run.inputDocuments} record(s) read)</span>}</strong>
          {run && !run.ok && <div className="error">{run.error}</div>}
          {run?.ok && <pre className="log tall">{run.output}</pre>}
          {run?.warnings?.map((w, i) => <div key={i} className="notice">{w}</div>)}
          {check && (check.valid ? <div className="notice">The X12 result is valid.</div> : <div className="error">The X12 result has problems:<ul>{check.plain.map((p, i) => <li key={i}>{p}</li>)}</ul></div>)}
          {canEdit && run?.ok && <button onClick={saveAsTest} disabled={!id || dirty} title={dirty ? 'Save first' : ''}>Keep as a test (this result becomes the expected result)</button>}
        </div>
      </div>
      {id && (
        <div className="card">
          <div className="row between"><strong>Saved tests</strong><button onClick={runAll} disabled={!tests.data?.length}>Run all tests</button></div>
          <p className="small muted">A mapping cannot be published while one of its saved tests fails. Tests run against the last saved version.</p>
          <table><tbody>
            {tests.data?.map(t => {
              const o = outcomes?.find(x => x.id === t.id)
              return (
                <tr key={t.id}><td>{t.name}</td>
                  <td>{o ? <Badge status={o.passed ? 'PASSED' : 'FAILED'} /> : <span className="muted small">not run</span>}</td>
                  <td className="small bad-text">{o?.error}</td>
                  <td className="actions">{canEdit && <button onClick={async () => { await api(`/api/mappings/${id}/tests/${t.id}`, { method: 'DELETE' }); tests.reload() }}>Delete</button>}</td></tr>
              )
            })}
            {tests.data?.length === 0 && <tr><td className="muted">No tests yet. Try a sample, then press "Keep as a test".</td></tr>}
          </tbody></table>
        </div>
      )}
    </div>
  )
}

// ---------------- review tab ----------------
function ReviewTab(p: {
  def: MappingDef; meta: MappingSummary | null; id: string | null; status: string; busy: boolean; dirty: boolean; canEdit: boolean; isAdmin: boolean
  onWorkflow: (k: 'submit' | 'publish' | 'reject') => void; onRestore: (d: MappingDef) => void
}) {
  const explain = useAsync(() => api<{ lines: string[]; summary: string }>('/api/mappings/explain', { body: { name: 'x', definition: stripSamples(p.def) } }), [JSON.stringify(stripSamples(p.def))])
  const versions = useAsync(() => (p.id ? api<Version[]>(`/api/mappings/${p.id}/versions`) : Promise.resolve([])), [p.id, p.meta?.revision])
  const [cmp, setCmp] = useState<{ from: number; to: number } | null>(null)
  return (
    <div className="stack">
      <div className="card stack">
        <strong>What this mapping does</strong>
        {explain.data && <ul>{explain.data.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>}
        {explain.data && explain.data.summary !== explain.data.lines.join('\n') && <div className="notice">{explain.data.summary}</div>}
      </div>
      <div className="card stack">
        <strong>Publishing</strong>
        <p className="muted">Channels only run the <em>published</em> version. Anyone with edit rights can send a draft for review. An administrator publishes it. Saved tests must pass first.</p>
        {!p.id && <p>Save the mapping first.</p>}
        {p.id && (
          <div className="row">
            {p.canEdit && <button disabled={p.busy || p.status === 'IN_REVIEW'} onClick={() => p.onWorkflow('submit')}>Send for review</button>}
            {p.isAdmin && <button className="primary" disabled={p.busy} onClick={() => p.onWorkflow('publish')}>Publish</button>}
            {p.isAdmin && p.status === 'IN_REVIEW' && <button className="danger" disabled={p.busy} onClick={() => p.onWorkflow('reject')}>Return for changes</button>}
          </div>
        )}
        {p.dirty && p.id && <div className="small muted">There are unsaved changes. They are saved first when you use these buttons.</div>}
      </div>
      {p.id && (
        <div className="card">
          <strong>History</strong>
          <table><thead><tr><th>Version</th><th>Who</th><th>When</th><th>Note</th><th></th></tr></thead>
            <tbody>{versions.data?.map(v => (
              <tr key={v.revision}><td>v{v.revision}{p.meta?.publishedRevision === v.revision && <> <Badge status="DEPLOYED" /></>}</td><td>{v.changedBy}</td><td className="small">{fmt(v.changedAt)}</td><td className="small">{v.note}</td>
                <td className="actions">
                  {versions.data!.some(o => o.revision < v.revision) && <button onClick={() => setCmp({ from: Math.max(...versions.data!.filter(o => o.revision < v.revision).map(o => o.revision)), to: v.revision })}>Compare with previous</button>}
                  {p.canEdit && <button onClick={() => p.onRestore(v.definition)}>Load this version</button>}</td></tr>
            ))}</tbody></table>
        </div>
      )}
      {p.id && cmp && <VersionDiff id={p.id} from={cmp.from} to={cmp.to} revisions={versions.data?.map(v => v.revision) ?? []} onChange={setCmp} />}
    </div>
  )
}

type MappingDiff = {
  from: number; to: number; changedLines: number
  rules: { path: string; kind: 'added' | 'removed' | 'changed'; before: unknown; after: unknown }[]
  lines: { kind: string; text: string }[]
  tests: { name: string; from: boolean | null; to: boolean; error?: string | null }[]
}

function ruleText(r: unknown) {
  if (!r) return ''
  const x = r as { sources?: string[]; constant?: string | null; steps?: string[]; when?: string | null; default?: string | null }
  const parts = [x.constant != null ? `constant "${x.constant}"` : `from ${(x.sources ?? []).join(', ') || '(nothing)'}`]
  if (x.steps?.length) parts.push(`then ${x.steps.join(' → ')}`)
  if (x.when) parts.push(`when ${x.when}`)
  if (x.default != null) parts.push(`default "${x.default}"`)
  return parts.join('; ')
}

function VersionDiff(p: { id: string; from: number; to: number; revisions: number[]; onChange: (c: { from: number; to: number } | null) => void }) {
  const d = useAsync(() => api<MappingDiff>(`/api/mappings/${p.id}/diff?from=${p.from}&to=${p.to}`), [p.id, p.from, p.to])
  const [raw, setRaw] = useState(false)
  const sel = (k: 'from' | 'to') => (
    <select aria-label={k === 'from' ? 'Compare from version' : 'Compare to version'} value={p[k]} onChange={e => p.onChange({ from: p.from, to: p.to, [k]: Number(e.target.value) })}>
      {p.revisions.map(r => <option key={r} value={r}>v{r}</option>)}
    </select>
  )
  return (
    <div className="card stack" data-testid="mapping-diff">
      <div className="row"><strong>Compare versions</strong> {sel('from')} → {sel('to')}
        <label className="row small"><input type="checkbox" checked={raw} onChange={e => setRaw(e.target.checked)} /> Show full definition diff</label>
        <button onClick={() => p.onChange(null)}>Close</button></div>
      <ErrorText error={d.error} />
      {d.data && (<>
        {d.data.rules.length === 0 ? <p className="muted">No rule changes between v{d.data.from} and v{d.data.to}.</p> : (
          <table><thead><tr><th>Change</th><th>Target</th><th>Before</th><th>After</th></tr></thead>
            <tbody>{d.data.rules.map(r => (
              <tr key={r.kind + r.path}><td><Badge status={r.kind === 'added' ? 'DEPLOYED' : r.kind === 'removed' ? 'ERROR' : 'PENDING'} /> {r.kind}</td>
                <td className="mono small">{r.path}</td><td className="small">{ruleText(r.before)}</td><td className="small">{ruleText(r.after)}</td></tr>
            ))}</tbody></table>
        )}
        {d.data.tests.length > 0 && (
          <table><thead><tr><th>Saved test</th><th>v{d.data.from}</th><th>v{d.data.to}</th></tr></thead>
            <tbody>{d.data.tests.map(t => (
              <tr key={t.name}><td>{t.name}</td><td>{t.from == null ? '–' : t.from ? 'pass' : 'fail'}</td>
                <td>{t.to ? 'pass' : <span className="diff-fail">fail{t.error ? `: ${t.error}` : ''}</span>}</td></tr>
            ))}</tbody></table>
        )}
        {raw && (
          <pre className="diff small">{d.data.lines.map((l, i) => (
            <div key={i} className={l.kind === '+' ? 'diff-add' : l.kind === '-' ? 'diff-del' : ''}>{l.kind} {l.text}</div>
          ))}</pre>
        )}
        <div className="small muted">{d.data.changedLines} changed line(s) in the definition (samples are left out).</div>
      </>)}
    </div>
  )
}
