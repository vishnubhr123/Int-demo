import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { ColDef } from 'ag-grid-community'
import { api } from '../api'
import { useAuth } from '../auth'
import { dateCol, selectCol, textCol } from '../components/grid/columns'
import { LpGrid } from '../components/grid/LpGrid'
import { toast } from '../components/Toast'
import { ErrorText, Modal, PageHead, fmt, useAsync } from '../ui'

interface HeldRow { id: string; channelId: string; channel: string; receivedAt: string; reason?: string | null; codes: string[]; invoices: string; vendor: string; titles: string[]; whatToDo: string }
interface Reason { code: string; title: string; whatToDo: string }

/** Work queue: documents that did not pass the check, each with a reason code and what to do. Nothing in here was delivered. */
export function Held() {
  const { can } = useAuth()
  const nav = useNavigate()
  const rows = useAsync(() => api<HeldRow[]>('/api/held'), [], 15000)
  const cat = useAsync(() => api<{ reasons: Reason[] }>('/api/profiles/catalog'), [])
  const [open, setOpen] = useState<HeldRow | null>(null)
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of rows.data ?? []) for (const c of r.codes) m.set(c, (m.get(c) ?? 0) + 1)
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [rows.data])
  const cols = useMemo<ColDef<HeldRow>[]>(() => [
    // most important first: narrow screens keep the first columns
    textCol<HeldRow>({ colId: 'invoices', headerName: 'Invoice(s)', field: 'invoices' }),
    selectCol<HeldRow>({ colId: 'codes', headerName: 'Reason', valueGetter: p => p.data?.codes.join(', '), options: (cat.data?.reasons ?? []).map(r => r.code), minWidth: 200 }),
    textCol<HeldRow>({ colId: 'vendor', headerName: 'Vendor', field: 'vendor' }),
    dateCol<HeldRow>({ colId: 'at', headerName: 'Received', field: 'receivedAt' }),
    textCol<HeldRow>({ colId: 'channel', headerName: 'Channel', field: 'channel' }),
    textCol<HeldRow>({ colId: 'reason', headerName: 'Details', field: 'reason', minWidth: 300 }),
  ], [cat.data])
  return (
    <>
      <PageHead title="Held documents"><span className="muted small">{rows.data?.length ?? 0} waiting</span></PageHead>
      <ErrorText error={rows.error} />
      {counts.length > 0 && <div className="reason-chips">{counts.map(([c, n]) => {
        const r = cat.data?.reasons.find(x => x.code === c)
        return <div key={c} className="reason-chip" title={r?.whatToDo}><b>{n}</b> {r?.title ?? c} <span className="mono small muted">{c}</span></div>
      })}</div>}
      <LpGrid<HeldRow> columns={cols} rows={rows.data ?? []} loading={rows.loading} rowId={r => r.id} storageKey="held" onRowClick={setOpen}
        rowActions={() => [
          { label: 'What to do', icon: 'messages', onClick: x => setOpen(x) },
          { label: 'Open the message', icon: 'messages', onClick: x => nav(`/messages?open=${x.id}`) },
        ]}
        empty={{ title: 'Nothing is held', text: 'Every document passed the check.' }} />
      {open && <HeldDetail row={open} reasons={cat.data?.reasons ?? []} canEdit={can('Editor')} onClose={() => setOpen(null)} onDone={() => { setOpen(null); rows.reload() }} />}
    </>
  )
}

function HeldDetail({ row, reasons, canEdit, onClose, onDone }: { row: HeldRow; reasons: Reason[]; canEdit: boolean; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  async function reprocess() {
    setError(null)
    try { const r = await api<{ messageId: string; status?: string }>(`/api/messages/${row.id}/reprocess`, { method: 'POST' }); toast.success(`Processed again: ${r.status ?? 'done'}.`); onDone() } catch (e) { setError((e as Error).message) }
  }
  async function reject() {
    setError(null)
    try { await api(`/api/held/${row.id}/reject`, { body: { note } }); toast.success('Rejected.'); onDone() } catch (e) { setError((e as Error).message) }
  }
  return (
    <Modal title={`Held: ${row.invoices || 'document'}`} onClose={onClose}>
      <div className="stack" data-testid="held-detail">
        <div className="small muted">{row.vendor} · {row.channel} · received {fmt(row.receivedAt)}</div>
        {row.codes.map(c => { const r = reasons.find(x => x.code === c); return <div key={c} className="verdict warn"><strong>{r?.title ?? c}</strong> <span className="mono small">{c}</span><span className="small" style={{ flexBasis: '100%' }}><b>What to do:</b> {r?.whatToDo}</span></div> })}
        {row.reason && <pre className="log" style={{ whiteSpace: 'pre-wrap' }}>{row.reason}</pre>}
        <ErrorText error={error} />
        {canEdit && <>
          <p className="small muted">After the profile or the data is fixed, process the original file again. If the document should never be processed, reject it with a reason.</p>
          <div className="row"><button className="primary" onClick={reprocess}>Process again</button></div>
          <div className="row"><input value={note} onChange={e => setNote(e.target.value)} placeholder="Why reject it?" aria-label="Reject reason" style={{ flex: 1, minWidth: 200 }} /><button className="danger" disabled={!note.trim()} onClick={reject}>Reject</button></div>
        </>}
      </div>
    </Modal>
  )
}
