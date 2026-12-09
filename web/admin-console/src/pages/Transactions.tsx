import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { Drawer } from '../components/Drawer'
import { Tabs } from '../components/Tabs'
import { toast } from '../components/Toast'
import { ErrorText, Field, PageHead, fmt, useAsync } from '../ui'

interface Flag { kind: string; key?: string; step?: string; line?: string; field?: string; expected?: number | null; actual?: number | null; minutes?: number; text: string; at: string }
interface Instance { id: string; definitionId: string; definition: string; kind: string; key: string; partner: string; status: string; outOfOrder: boolean; openedAt: string; updatedAt: string; completedAt?: string | null; lateSince?: string | null; flags: Flag[]; steps: string[] }
interface Search { total: number; counts: Record<string, number>; items: Instance[] }
interface StepInfo { id: string; name: string; docType: string; required: boolean; after?: string | null; deadlineHours?: number | null; due?: string | null; received: number; first?: string | null }
interface Doc { id: string; step: string; docType: string; messageId: string; channelId: string; channel: string; direction: string; control: string; sender: string; receiver: string; receivedAt: string; lateMinutes?: number | null; ackStatus?: string | null }
interface Detail { instance: Instance; steps: StepInfo[]; documents: Doc[]; comparison: { line: string; item: string; byStep: Record<string, { quantity?: number | null; price?: number | null; amount?: number | null } | null> }[] }
interface Definition { id: string; name: string; kind: string; version: number; active: boolean; updatedBy: string; updatedAt: string; definition: unknown }
interface Unlinked { id: number; messageId: string; channelId: string; docType: string; reason: string; at: string }
interface Report { days: number; rows: { definition: string; partner: string; total: number; complete: number; onTime: number; onTimeShare: number }[] }

const STATUS: Record<string, [string, string]> = { open: ['Open', ''], complete: ['Complete', 'good'], late: ['Late', 'bad'], mismatch: ['Mismatch', 'warn'], rejected: ['Rejected', 'bad'] }
const ACK: Record<string, string> = { A: '997 accepted', E: '997 accepted with errors', P: '997 partly accepted', R: '997 rejected' }

/** Business transactions (an order with its 850, 855, 856 and 810; a claim with its 837 and 835): status, timeline, line comparison. */
export function Transactions() {
  const [tab, setTab] = useState('all')
  const [key, setKey] = useState('')
  const [partner, setPartner] = useState('')
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<string | null>(null)
  const size = 50
  const isList = !['definitions', 'unlinked', 'report'].includes(tab)
  const q = useAsync(() => isList ? api<Search>(`/api/processes/instances?status=${tab}&key=${encodeURIComponent(key)}&partner=${encodeURIComponent(partner)}&limit=${size}&offset=${page * size}`) : Promise.resolve(null), [tab, key, partner, page], 15000)
  const counts = q.data?.counts ?? {}
  const all = Object.values(counts).reduce((a, b) => a + b, 0)
  useEffect(() => setPage(0), [tab, key, partner])
  return (
    <>
      <PageHead title="Transactions" />
      <p className="muted small">Each order (850 → 855 → 856 → 810) and each claim (837 → 277CA → 835) is followed across its documents, on every channel. Late, mismatched and rejected documents are flagged; the alerts "A business document is late" and "Business documents disagree" can tell you.</p>
      <Tabs active={tab} onChange={setTab} tabs={[
        { key: 'all', label: 'All', count: q.data ? all : null }, { key: 'open', label: 'Open', count: counts.open ?? 0 }, { key: 'late', label: 'Late', count: counts.late ?? 0 },
        { key: 'mismatch', label: 'Mismatch', count: counts.mismatch ?? 0 }, { key: 'rejected', label: 'Rejected', count: counts.rejected ?? 0 }, { key: 'complete', label: 'Complete', count: counts.complete ?? 0 },
        { key: 'unlinked', label: 'Not linked' }, { key: 'report', label: 'On time' }, { key: 'definitions', label: 'Processes' }]} />
      {isList && <>
        <div className="row" style={{ margin: '8px 0' }}>
          <input value={key} onChange={e => setKey(e.target.value)} placeholder="PO, invoice or claim number" aria-label="Find by number" style={{ maxWidth: 260 }} />
          <input value={partner} onChange={e => setPartner(e.target.value)} placeholder="Partner id" aria-label="Partner" style={{ maxWidth: 200 }} />
          <span style={{ flex: 1 }} />
          <span className="small muted">{q.data ? `${q.data.total.toLocaleString()} transaction(s)` : ''}</span>
          <button className="sm" disabled={page === 0} onClick={() => setPage(p => p - 1)}>Previous</button>
          <button className="sm" disabled={!q.data || (page + 1) * size >= q.data.total} onClick={() => setPage(p => p + 1)}>Next</button>
        </div>
        <ErrorText error={q.error} />
        <div className="table-scroll" data-testid="transactions">
          <table className="dense">
            <thead><tr><th>Number</th><th>Process</th><th>Partner</th><th>Status</th><th>Documents</th><th>Opened</th><th>What needs attention</th></tr></thead>
            <tbody>
              {(q.data?.items ?? []).map(i => {
                const st = STATUS[i.status] ?? [i.status, '']
                const flag = i.flags.find(f => f.kind === 'rejected') ?? i.flags.find(f => f.kind === 'mismatch') ?? i.flags.find(f => f.kind === 'late') ?? i.flags.find(f => f.kind === 'out-of-order')
                return (
                  <tr key={i.id} className="clickable" onClick={() => setOpen(i.id)}>
                    <td className="mono small"><a href="#" onClick={e => { e.preventDefault(); setOpen(i.id) }}>{i.key}</a></td>
                    <td className="small">{i.definition}</td>
                    <td className="small">{i.partner}</td>
                    <td><span className={`pill ${st[1]}`}>{st[0]}</span>{i.outOfOrder && <span className="pill sm" title="The first document seen was not the first step">out of order</span>}</td>
                    <td className="small">{i.steps.join(' · ')}</td>
                    <td className="small">{fmt(i.openedAt)}</td>
                    <td className="small" style={{ maxWidth: 380 }}>{flag?.text ?? ''}{i.flags.length > 1 ? <span className="muted"> (+{i.flags.length - 1})</span> : null}</td>
                  </tr>
                )
              })}
              {q.data && q.data.items.length === 0 && <tr><td colSpan={7} className="mb-empty">No transactions here. They appear when channels receive or send 850, 855, 856, 810, 837, 277CA or 835 files.</td></tr>}
            </tbody>
          </table>
        </div>
      </>}
      {tab === 'unlinked' && <UnlinkedList />}
      {tab === 'report' && <OnTime />}
      {tab === 'definitions' && <Definitions />}
      {open && <InstanceDrawer id={open} onClose={() => setOpen(null)} />}
    </>
  )
}

function InstanceDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const nav = useNavigate()
  const d = useAsync(() => api<Detail>(`/api/processes/instances/${id}`), [id])
  const i = d.data?.instance
  const stepIds = d.data?.steps.map(s => s.id) ?? []
  const num = (v?: number | null) => (v === null || v === undefined ? '' : v.toLocaleString())
  return (
    <Drawer title={i ? `${i.definition} ${i.key}` : 'Transaction'} onClose={onClose}>
      <ErrorText error={d.error} />
      {d.data && i && <div className="stack" data-testid="transaction-detail">
        <div className="row"><span className={`pill ${(STATUS[i.status] ?? ['', ''])[1]}`}>{(STATUS[i.status] ?? [i.status])[0]}</span><span className="small muted">{i.partner} · opened {fmt(i.openedAt)}{i.completedAt ? ` · complete ${fmt(i.completedAt)}` : ''}</span></div>
        {i.flags.length > 0 && <div className="stack">{i.flags.map((f, n) => <div key={n} className={f.kind === 'mismatch' || f.kind === 'arrived-late' || f.kind === 'out-of-order' ? 'notice' : 'error'}><strong>{f.kind.replace('-', ' ')}</strong> {f.text} <span className="small muted">{fmt(f.at)}</span></div>)}</div>}
        <h4 style={{ margin: 0 }}>Steps</h4>
        <table className="dense"><thead><tr><th>Step</th><th>Document</th><th>Due</th><th>Received</th></tr></thead>
          <tbody>{d.data.steps.map(s => <tr key={s.id}>
            <td className="small"><b>{s.id}</b> {s.name}{!s.required && <span className="muted"> (optional)</span>}</td>
            <td className="small">{s.received > 0 ? <span className="pill good sm">{s.received} received</span> : s.due && new Date(s.due) < new Date() && s.required ? <span className="pill bad sm">missing</span> : <span className="pill sm">waiting</span>}</td>
            <td className="small">{s.due ? fmt(s.due) : s.deadlineHours ? `${s.deadlineHours} h after ${s.after}` : ''}</td>
            <td className="small">{s.first ? fmt(s.first) : ''}</td></tr>)}</tbody></table>
        <h4 style={{ margin: 0 }}>Timeline</h4>
        <div className="stack" data-testid="transaction-timeline">{d.data.documents.map(doc => (
          <div key={doc.id} className="row card" style={{ padding: 8 }}>
            <b className="mono">{doc.step}</b>
            <span className="small">{fmt(doc.receivedAt)}</span>
            <span className="small muted">{doc.direction === 'in' ? 'received' : 'sent'} on {doc.channel || doc.channelId.slice(0, 8)} · {doc.sender} → {doc.receiver} · ST {doc.control}</span>
            {doc.lateMinutes ? <span className="pill bad sm">{doc.lateMinutes} min late</span> : null}
            {doc.ackStatus && <span className={`pill sm ${doc.ackStatus === 'A' ? 'good' : doc.ackStatus === 'R' ? 'bad' : 'warn'}`}>{ACK[doc.ackStatus] ?? doc.ackStatus}</span>}
            <span style={{ flex: 1 }} />
            <button className="sm" onClick={() => nav(`/message-browser?channelId=${doc.channelId}&open=${doc.messageId}`)}>Message</button>
          </div>))}</div>
        {d.data.comparison.length > 0 && <>
          <h4 style={{ margin: 0 }}>Lines</h4>
          <div className="table-scroll" data-testid="transaction-lines">
            <table className="dense">
              <thead><tr><th>Line</th><th>Item</th>{stepIds.map(s => <th key={s} className="num">{s}</th>)}</tr></thead>
              <tbody>{d.data.comparison.map(l => {
                const qs = stepIds.map(s => l.byStep[s]?.quantity).filter(v => v !== null && v !== undefined)
                const differs = new Set(qs).size > 1
                return <tr key={l.line}><td className="mono small">{l.line}</td><td className="small">{l.item}</td>
                  {stepIds.map(s => { const v = l.byStep[s]; return <td key={s} className={`num small ${differs ? 'bad-text' : ''}`}>{v ? <>{num(v.quantity)}{v.price !== null && v.price !== undefined ? <span className="muted"> @ {num(v.price)}</span> : null}{v.amount !== null && v.amount !== undefined ? <span className="muted"> {num(v.amount)}</span> : null}</> : <span className="muted">-</span>}</td> })}</tr>
              })}</tbody>
            </table>
          </div>
        </>}
      </div>}
    </Drawer>
  )
}

function UnlinkedList() {
  const nav = useNavigate()
  const u = useAsync(() => api<Unlinked[]>('/api/processes/unlinked'), [], 30000)
  return (
    <div className="table-scroll" data-testid="unlinked">
      <p className="small muted">Documents whose number could not be read (for example an empty BEG03). Fix the file or the process's field path, then reprocess the message.</p>
      <ErrorText error={u.error} />
      <table className="dense"><thead><tr><th>When</th><th>Document</th><th>Why</th><th></th></tr></thead>
        <tbody>{(u.data ?? []).map(x => <tr key={x.id}><td className="small">{fmt(x.at)}</td><td className="small">{x.docType}</td><td className="small">{x.reason}</td>
          <td>{x.channelId !== '00000000-0000-0000-0000-000000000000' && <button className="sm" onClick={() => nav(`/message-browser?channelId=${x.channelId}&open=${x.messageId}`)}>Message</button>}</td></tr>)}
          {u.data && u.data.length === 0 && <tr><td colSpan={4} className="mb-empty">Every document was linked.</td></tr>}</tbody></table>
    </div>
  )
}

function OnTime() {
  const [days, setDays] = useState(30)
  const r = useAsync(() => api<Report>(`/api/processes/report?days=${days}`), [days])
  return (
    <div className="stack" data-testid="on-time">
      <label className="small">Period <select value={days} onChange={e => setDays(Number(e.target.value))}>{[7, 30, 90, 365].map(d => <option key={d} value={d}>last {d} days</option>)}</select></label>
      <ErrorText error={r.error} />
      <table className="dense"><thead><tr><th>Process</th><th>Partner</th><th className="num">Transactions</th><th className="num">Complete</th><th className="num">On time</th><th className="num">On-time share</th></tr></thead>
        <tbody>{(r.data?.rows ?? []).map((x, n) => <tr key={n}><td className="small">{x.definition}</td><td className="small">{x.partner}</td><td className="num">{x.total}</td><td className="num">{x.complete}</td><td className="num">{x.onTime}</td>
          <td className="num"><span className={`pill sm ${x.onTimeShare >= 95 ? 'good' : x.onTimeShare >= 80 ? 'warn' : 'bad'}`}>{x.onTimeShare}%</span></td></tr>)}</tbody></table>
    </div>
  )
}

function Definitions() {
  const { can } = useAuth()
  const list = useAsync(() => api<Definition[]>('/api/processes/definitions'), [])
  const [edit, setEdit] = useState<{ id?: string; text: string; active: boolean } | null>(null)
  const [sample, setSample] = useState('')
  const [problems, setProblems] = useState<string[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!edit) return
    const t = setTimeout(() => api<{ ok: boolean; problems: string[] }>('/api/processes/definitions/check', { body: { definition: edit.text, sample: sample || null } }).then(r => setProblems(r.problems)).catch(() => setProblems(null)), 400)
    return () => clearTimeout(t)
  }, [edit, sample])
  async function save() {
    if (!edit) return
    setError(null)
    try {
      if (edit.id) await api(`/api/processes/definitions/${edit.id}`, { method: 'PUT', body: { definition: edit.text, active: edit.active, sample: sample || null } })
      else await api('/api/processes/definitions', { body: { definition: edit.text, active: edit.active, sample: sample || null } })
      toast.success('Process saved. New documents use it within 15 seconds.'); setEdit(null); list.reload()
    } catch (e) { setError((e as Error).message) }
  }
  return (
    <div className="stack" data-testid="process-definitions">
      <p className="small muted">A process lists its document steps, where each document carries the order or claim number (field path such as BEG03, PRF01, BIG04, CLM01 or REF[PO]02), deadlines ("deadlineHours" after an earlier step) and checks between documents (quantity, price or amount; equal or not more; tolerance; lines matched by line number or item).</p>
      <ErrorText error={list.error} />
      <table className="dense"><thead><tr><th>Process</th><th>Kind</th><th>Version</th><th>Status</th><th>Changed</th><th></th></tr></thead>
        <tbody>{(list.data ?? []).map(d => <tr key={d.id}><td>{d.name}</td><td className="small">{d.kind}</td><td className="num">v{d.version}</td><td><span className={`pill sm ${d.active ? 'good' : ''}`}>{d.active ? 'on' : 'off'}</span></td>
          <td className="small muted">{fmt(d.updatedAt)} {d.updatedBy}</td>
          <td>{can('Editor') && <button className="sm" onClick={() => setEdit({ id: d.id, text: JSON.stringify(d.definition, null, 2), active: d.active })}>Edit</button>}</td></tr>)}</tbody></table>
      {can('Editor') && !edit && <div><button onClick={() => setEdit({ text: JSON.stringify({ name: 'New process', kind: 'order', steps: [{ id: '850', docType: '850', name: 'Purchase order', keyPath: 'BEG03', first: true }], checks: [] }, null, 2), active: true })}>New process</button></div>}
      {edit && <div className="card stack" data-testid="process-editor">
        <Field label="Process (JSON)"><textarea className="code" rows={16} value={edit.text} onChange={e => setEdit({ ...edit, text: e.target.value })} spellCheck={false} aria-label="Process definition" /></Field>
        <Field label="Sample file (optional)" help="An X12 file of one of the steps: the field paths are checked against it."><textarea className="code" rows={4} value={sample} onChange={e => setSample(e.target.value)} spellCheck={false} aria-label="Sample file" /></Field>
        <label className="check"><input type="checkbox" checked={edit.active} onChange={e => setEdit({ ...edit, active: e.target.checked })} /> Switched on</label>
        {problems && (problems.length === 0 ? <div className="small good-text" data-testid="process-ok">The process is valid.</div> : <div className="error" data-testid="process-problems"><ul>{problems.map((p, n) => <li key={n}>{p}</li>)}</ul></div>)}
        <ErrorText error={error} />
        <div className="row"><button className="primary" disabled={(problems?.length ?? 0) > 0} onClick={save}>Save</button><button onClick={() => setEdit(null)}>Cancel</button></div>
      </div>}
    </div>
  )
}
