import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, session } from '../api'
import { useAuth } from '../auth'
import { toast } from '../components/Toast'
import { ErrorText, Field, PageHead, useAsync } from '../ui'
/*
 * Interface inventory: Mirth inventory workbooks (one per server) imported once, then searchable here and by the Copilot.
 * Each interface shows what it is for, how it connects, where it routes, and whether it already has a NexBridge channel.
 */
interface Item { node: string; name: string; type: string; direction: string; role: string; partner: string; documents: string; purpose: string; migrated: boolean; disabled: boolean; hardCodedSecret: boolean }
interface Summary { interfaces: number; partners: number; migrated: number; disabled: number; hardCodedSecrets: number; byNode: Record<string, number>; byKind: Record<string, number>; byDirection: Record<string, number>; topPartners: { partner: string; count: number }[] }
interface ListResult { summary: Summary; total: number; items: Item[] }
type Detail = Record<string, unknown> & { technical?: Record<string, string>; destinations?: Record<string, string>[]; routes?: { from: string; to: string; via: string; condition: string; kind: string }[] }

export function InterfaceInventory() {
  const { can } = useAuth()
  const [q, setQ] = useState('')
  const [node, setNode] = useState('')
  const [kind, setKind] = useState('')
  const [direction, setDirection] = useState('')
  const [status, setStatus] = useState('')
  const [open, setOpen] = useState<Item | null>(null)
  const qs = new URLSearchParams({ q, node, kind, direction }).toString()
  const list = useAsync(() => api<ListResult>('/api/inventory?' + qs), [qs])
  const items = useMemo(() => (list.data?.items ?? []).filter(i => !status || (status === 'migrated' ? i.migrated : status === 'todo' ? !i.migrated && !i.disabled : status === 'disabled' ? i.disabled : i.hardCodedSecret)), [list.data, status])
  const s = list.data?.summary

  return (
    <>
      <PageHead title="Interface inventory">
        {can('Editor') && <ImportButton onDone={list.reload} />}
      </PageHead>
      <p className="muted small" style={{ maxWidth: 900 }}>The interfaces of your Mirth servers, from their inventory workbooks: what each is for, its documents and partner, how it connects and where it routes, and whether it already
        has a NexBridge channel. The Copilot answers questions from this list, for example <em>what does EDI_Inbound_X do</em> or <em>migration status of a vendor</em>. Secret values in the workbooks (Slack webhooks, tokens) are masked on import.</p>
      <ErrorText error={list.error} />
      {s && s.interfaces === 0 && <div className="card">No inventory yet. {can('Editor') ? 'Press Import workbook and choose the inventory .xlsx of each Mirth server.' : 'Ask an editor to import the inventory workbooks.'}</div>}
      {s && s.interfaces > 0 && <>
        <div className="cards" data-testid="inventory-summary">
          {([['Interfaces', s.interfaces, ''], ['Partners', s.partners, ''], ['In NexBridge', s.migrated, 'good'], ['Still to move', s.interfaces - s.migrated - s.disabled, ''], ['Disabled in Mirth', s.disabled, ''], ['Hard-coded secrets', s.hardCodedSecrets, s.hardCodedSecrets ? 'bad' : '']] as [string, number, string][]).map(([l, n, c]) =>
            <div key={l} className={`stat ${c}`}><div className="n">{n.toLocaleString()}</div><div className="l">{l}</div></div>)}
        </div>
        <div className="small muted" style={{ margin: '6px 0' }}>{Object.entries(s.byNode).map(([k, v]) => `${k}: ${v}`).join(' · ')}{s.interfaces ? ` · ${Math.round(100 * s.migrated / s.interfaces)}% migrated` : ''}</div>
        <div className="row" style={{ margin: '8px 0' }}>
          <input className="grow" placeholder="Search name, partner, document, purpose…" value={q} onChange={e => setQ(e.target.value)} aria-label="Search inventory" />
          <select value={node} onChange={e => setNode(e.target.value)} aria-label="Server"><option value="">All servers</option>{Object.keys(s.byNode).map(k => <option key={k}>{k}</option>)}</select>
          <select value={kind} onChange={e => setKind(e.target.value)} aria-label="Type"><option value="">All types</option>{Object.keys(s.byKind).map(k => <option key={k}>{k}</option>)}</select>
          <select value={direction} onChange={e => setDirection(e.target.value)} aria-label="Direction"><option value="">All directions</option>{Object.keys(s.byDirection).map(k => <option key={k}>{k}</option>)}</select>
          <select value={status} onChange={e => setStatus(e.target.value)} aria-label="Status"><option value="">Any status</option><option value="todo">Still to move</option><option value="migrated">In NexBridge</option><option value="disabled">Disabled in Mirth</option><option value="secret">Hard-coded secret</option></select>
        </div>
        <div className="muted small">{items.length} of {list.data?.total ?? 0} shown</div>
        <div className="table-scroll" style={{ maxHeight: 560 }} data-testid="inventory-table">
          <table className="dense">
            <thead><tr><th>Interface</th><th>Server</th><th>Type</th><th>Direction</th><th>Partner</th><th>Documents</th><th>Status</th></tr></thead>
            <tbody>{items.map(i => <tr key={i.node + i.name} onClick={() => setOpen(i)} style={{ cursor: 'pointer' }} className={open?.name === i.name && open.node === i.node ? 'selected' : ''}>
              <td className="mono small">{i.name}</td><td className="small">{i.node}</td><td className="small">{i.type}</td><td className="small">{i.direction}</td>
              <td className="small">{i.partner}</td><td className="small">{i.documents}</td>
              <td>{i.migrated ? <span className="pill good sm">in NexBridge</span> : i.disabled ? <span className="pill sm">disabled</span> : <span className="pill warn sm">to move</span>}{i.hardCodedSecret && <span className="pill bad sm" title="The Mirth code holds a hard-coded secret; move it to Configuration">secret</span>}</td>
            </tr>)}</tbody>
          </table>
        </div>
        {open && <DetailCard item={open} onClose={() => setOpen(null)} />}
      </>}
    </>
  )
}

function ImportButton({ onDone }: { onDone: () => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  async function upload(files: FileList | null) {
    if (!files?.length) return
    setBusy(true)
    const form = new FormData()
    for (const f of Array.from(files)) form.append('files', f)
    try {
      const r = await fetch('/api/inventory/import', { method: 'POST', body: form, headers: session.token ? { Authorization: `Bearer ${session.token}` } : {} })
      const b = await r.json()
      if (!r.ok) throw new Error(b.error ?? `HTTP ${r.status}`)
      for (const f of b.files) f.error ? toast.error(`${f.file}: ${f.error}`) : toast.success(`${f.node}: ${f.interfaces} interfaces imported. ${f.notes.join(' ')}`)
      onDone()
    } catch (e) { toast.error((e as Error).message) } finally { setBusy(false); if (ref.current) ref.current.value = '' }
  }
  return <>
    <input ref={ref} type="file" accept=".xlsx" multiple hidden onChange={e => upload(e.target.files)} data-testid="inventory-file" />
    <button className="primary" disabled={busy} onClick={() => ref.current?.click()}>{busy ? 'Importing…' : 'Import workbook'}</button>
  </>
}

function DetailCard({ item, onClose }: { item: Item; onClose: () => void }) {
  const d = useAsync(() => api<Detail>(`/api/inventory/item?name=${encodeURIComponent(item.name)}&node=${encodeURIComponent(item.node)}`), [item.name, item.node])
  const x = d.data
  return (
    <div className="card" style={{ marginTop: 12 }} data-testid="inventory-detail">
      <div className="row between"><h3 style={{ margin: 0 }} className="mono">{item.name}</h3><button className="sm" onClick={onClose}>Close</button></div>
      <ErrorText error={d.error} />
      {x && <>
        <p className="small">{String(x.purpose ?? '')}</p>
        <div className="grid2 small">
          <Field label="Server / type / direction"><div>{item.node} · {item.type} · {item.direction} · {String(x.role ?? '')}</div></Field>
          <Field label="Partner and documents"><div>{item.partner || '—'} · {item.documents || '—'}</div></Field>
        </div>
        {x.processOfConnection ? <Field label="Process of connection"><pre className="small" style={{ whiteSpace: 'pre-wrap' }}>{String(x.processOfConnection)}</pre></Field> : null}
        {x.notes ? <Field label="Notes"><div className="small">{String(x.notes)}</div></Field> : null}
        {x.routes && x.routes.length > 0 && <Field label="Routing"><div className="small">{x.routes.map((r, i) => <div key={i}><span className="mono">{r.from}</span> → <span className="mono">{r.to}</span> <span className="muted">{[r.via, r.kind, r.condition].filter(Boolean).join(' · ')}</span></div>)}</div></Field>}
        {x.destinations && x.destinations.length > 0 && <Field label="Destinations"><div className="small">{x.destinations.map((r, i) => <div key={i}>{Object.entries(r).map(([k, v]) => `${k}: ${v}`).join(' · ')}</div>)}</div></Field>}
        {x.technical && <details><summary className="small">Technical details</summary><table className="dense small"><tbody>{Object.entries(x.technical).map(([k, v]) => <tr key={k}><th>{k}</th><td style={{ whiteSpace: 'pre-wrap' }}>{v}</td></tr>)}</tbody></table></details>}
        <div className="row" style={{ marginTop: 8 }}>
          {item.migrated ? <Link to={`/channels`}>Open in Channels</Link> : <Link to="/import">Import its Mirth export</Link>}
          <Link to={`/copilot`}>Ask the Copilot</Link>
        </div>
      </>}
    </div>
  )
}
