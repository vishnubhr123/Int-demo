import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { ErrorText, PageHead, fmt, useAsync } from '../ui'
import { DocResult } from './Profiles'

interface DocRow { id: string; messageId: string; channelId: string; channelName: string; vendor: string; docType: string; invoiceNumber: string; poNumber: string; transactionId: string; customerCode: string; total?: number | null; status: string; holdCodes: string; messageStatus: string; createdAt: string }
interface Canon { documents: { invoiceNumber: string; documentType: string; poNumber: string; transactionId: string; customer: { customerCode: string; tenantId: string; platform: string }; summary: Record<string, number>; stated: { total?: number | null }; lines: unknown[]; holds: { code: string; message: string }[]; trace: string[] }[] }

const STATUS_TEXT: Record<string, string> = { READY: 'Delivered or queued', HELD: 'Held', REJECTED: 'Rejected' }

/** Find any document by PO, invoice, transaction id, vendor or customer, and see each step it went through. */
export function Trace() {
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<DocRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [detail, setDetail] = useState<Record<string, Canon | null>>({})
  const reasons = useAsync(() => api<{ reasons: { code: string; title: string; whatToDo: string }[] }>('/api/profiles/catalog'), [])
  const hint = (code: string) => reasons.data?.reasons.find(r => r.code === code)
  async function search(e?: React.FormEvent) {
    e?.preventDefault(); setError(null)
    try { setRows(await api<DocRow[]>(`/api/trace?q=${encodeURIComponent(q.trim())}`)) } catch (x) { setError((x as Error).message) }
  }
  async function expand(r: DocRow) {
    setOpen(open === r.id ? null : r.id)
    if (detail[r.messageId] !== undefined) return
    try {
      const m = await api<{ transformed?: string | null }>(`/api/messages/${r.messageId}`)
      setDetail(d => ({ ...d, [r.messageId]: m.transformed ? JSON.parse(m.transformed) as Canon : null }))
    } catch { setDetail(d => ({ ...d, [r.messageId]: null })) }
  }
  return (
    <>
      <PageHead title="Find a document" />
      <form className="card row trace-search" onSubmit={search}>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="PO number, invoice number, vendor or customer code" aria-label="Find a document" style={{ flex: 1, minWidth: 220 }} autoFocus />
        <button className="primary" disabled={q.trim().length < 2}>Find</button>
      </form>
      <ErrorText error={error} />
      {rows && rows.length === 0 && <p className="muted">Nothing found. Only documents processed by a vendor profile are listed.</p>}
      {rows && rows.length > 0 && <div className="stack" data-testid="trace-results">
        {rows.map(r => (
          <div key={r.id} className={`card trace-row ${r.status === 'HELD' ? 'held' : ''}`}>
            <button className="trace-head" onClick={() => expand(r)} aria-expanded={open === r.id}>
              <span className="th-main"><b>{r.docType === 'credit' ? 'Credit' : 'Invoice'} {r.invoiceNumber}</b> <span className="muted small">PO {r.poNumber || '-'} · {r.vendor} · customer {r.customerCode || '-'}</span></span>
              <span className="th-side"><span className="num">{r.total?.toFixed(2)}</span> <span className={`pill ${r.status === 'READY' ? 'good' : 'bad'}`}>{STATUS_TEXT[r.status] ?? r.status}{r.holdCodes ? `: ${r.holdCodes}` : ''}</span> <span className="small muted">{fmt(r.createdAt)}</span></span>
            </button>
            {open === r.id && <div className="stack" style={{ marginTop: 10 }}>
              <div className="steps">
                <span className="ok">Received</span><span className="ok">Mapped</span><span className="ok">Routines</span>
                <span className={r.status === 'READY' ? 'ok' : 'bad'}>Check {r.status === 'READY' ? 'passed' : 'held'}</span>
                <span className={r.messageStatus === 'SENT' ? 'ok' : r.status === 'READY' ? 'wait' : 'off'}>Delivered{r.messageStatus === 'QUEUED' ? ' (queued)' : ''}</span>
              </div>
              {(() => { const c = detail[r.messageId]; const d = c?.documents.find(x => x.invoiceNumber === r.invoiceNumber); return d ? <DocResult d={{ ...d, lines: d.lines.length, held: d.holds.length > 0, holdDetails: d.holds.map(h => ({ ...h, title: hint(h.code)?.title ?? h.code, whatToDo: hint(h.code)?.whatToDo ?? '' })) }} /> : detail[r.messageId] === undefined ? <p className="muted small">Loading…</p> : null })()}
              <div className="row"><button className="sm" onClick={() => nav(`/messages?open=${r.messageId}`)}>Open the message (payloads, replay)</button><span className="small muted">Channel {r.channelName} · transaction {r.transactionId}</span></div>
            </div>}
          </div>
        ))}
      </div>}
    </>
  )
}
