import { useState, type FormEvent } from 'react'
import { api, type Channel } from '../api'
import { useAuth } from '../auth'
import { Drawer } from '../components/Drawer'
import { toast } from '../components/Toast'
import { ErrorText, Field, Modal, PageHead, fmt, useAsync } from '../ui'

interface Partner { id: string; name: string; isaIds: string[]; gsIds: string[]; as2Ids: string[]; stage: string; testChannelId?: string | null; prodChannelId?: string | null; maxUploadBytes: number; extensions: string; slo: { ackMinutes?: number; maxErrorPercent?: number; onTimePercent?: number }; createdBy: string; requestedBy?: string | null; requestedAt?: string | null; approvedBy?: string | null; approvedAt?: string | null }
interface Detail { partner: Partner; users: { id: string; email: string; displayName: string; enabled: boolean; mfaEnabled: boolean; lastLoginAt?: string | null; mustChangePassword: boolean }[]; onboarding: { ready: boolean; items: { key: string; label: string; required: boolean; done: boolean; at?: string | null; note: string }[] }; slos: { last7: P; last30: P } }
interface P { days: number; messages: number; ackOnTimePercent?: number | null; errorPercent: number; onTimePercent?: number | null; ackMet: boolean; errorMet: boolean; onTimeMet: boolean }

/** Staff side of the partner portal: partners, their portal users, onboarding checklist, approval to production, service levels. */
export function PortalPartners() {
  const { can } = useAuth()
  const list = useAsync(() => api<Partner[]>('/api/portal-partners'), [])
  const [edit, setEdit] = useState<Partial<Partner> | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  return (
    <>
      <PageHead title="Partner portal">{can('Admin') && <button className="primary" onClick={() => setEdit({ isaIds: [], gsIds: [], as2Ids: [], extensions: '.edi,.x12,.txt,.xml,.csv,.json', maxUploadBytes: 10485760, slo: {} })}>New partner</button>}</PageHead>
      <p className="muted small">Trading partners sign in to their own portal: they send files, see their files with the 997/999, TA1 and AS2 receipts, follow onboarding and see their service levels. They never see other partners or staff screens, and they must use two-step sign-in.</p>
      <ErrorText error={list.error} />
      <div className="table-scroll" data-testid="portal-partners">
        <table className="dense">
          <thead><tr><th>Partner</th><th>Ids</th><th>Stage</th><th>Production</th><th></th></tr></thead>
          <tbody>{(list.data ?? []).map(p => <tr key={p.id}>
            <td><a href="#" onClick={e => { e.preventDefault(); setOpen(p.id) }}>{p.name}</a></td>
            <td className="small mono">{[...p.isaIds, ...p.gsIds, ...p.as2Ids.map(a => 'AS2 ' + a)].join(', ')}</td>
            <td><span className={`pill sm ${p.stage === 'production' ? 'good' : 'warn'}`}>{p.stage}</span>{p.requestedAt && p.stage === 'test' && <span className="pill sm warn">requested</span>}</td>
            <td className="small">{p.approvedAt ? `approved by ${p.approvedBy} ${fmt(p.approvedAt)}` : ''}</td>
            <td className="row"><button className="sm" onClick={() => setOpen(p.id)}>Open</button>{can('Admin') && <button className="sm" onClick={() => setEdit(p)}>Edit</button>}</td>
          </tr>)}
            {list.data && list.data.length === 0 && <tr><td colSpan={5} className="mb-empty">No portal partners yet.</td></tr>}</tbody>
        </table>
      </div>
      {edit && <PartnerForm initial={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); list.reload() }} />}
      {open && <PartnerDrawer id={open} onClose={() => { setOpen(null); list.reload() }} />}
    </>
  )
}

function PartnerForm({ initial, onClose, onDone }: { initial: Partial<Partner>; onClose: () => void; onDone: () => void }) {
  const channels = useAsync(() => api<Channel[]>('/api/channels'), [])
  const ids = (v?: string[]) => (v ?? []).join(', ')
  const [f, setF] = useState({ name: initial.name ?? '', isa: ids(initial.isaIds), gs: ids(initial.gsIds), as2: ids(initial.as2Ids), test: initial.testChannelId ?? '', prod: initial.prodChannelId ?? '',
    mb: String((initial.maxUploadBytes ?? 10485760) / 1048576), ext: initial.extensions ?? '', ack: initial.slo?.ackMinutes?.toString() ?? '', err: initial.slo?.maxErrorPercent?.toString() ?? '', onTime: initial.slo?.onTimePercent?.toString() ?? '' })
  const [error, setError] = useState<string | null>(null)
  const split = (v: string) => v.split(/[,\s]+/).map(x => x.trim()).filter(Boolean)
  async function save(e: FormEvent) {
    e.preventDefault(); setError(null)
    const n = (v: string) => (v.trim() === '' ? undefined : Number(v))
    const body = { name: f.name, isaIds: split(f.isa), gsIds: split(f.gs), as2Ids: split(f.as2), testChannelId: f.test || null, prodChannelId: f.prod || null, maxUploadBytes: Math.round(Number(f.mb || '10') * 1048576), extensions: f.ext, slo: { ackMinutes: n(f.ack), maxErrorPercent: n(f.err), onTimePercent: n(f.onTime) } }
    try {
      if (initial.id) await api(`/api/portal-partners/${initial.id}`, { method: 'PUT', body }); else await api('/api/portal-partners', { body })
      toast.success('Partner saved.'); onDone()
    } catch (err) { setError((err as Error).message) }
  }
  const sel = (k: 'test' | 'prod') => <select value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })}><option value="">none</option>{channels.data?.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
  return (
    <Modal title={initial.id ? `Edit ${initial.name}` : 'New portal partner'} onClose={onClose} wide>
      <form className="stack" onSubmit={save} data-testid="portal-partner-form">
        <Field label="Name *"><input required value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid2">
          <Field label="ISA ids (ISA06 / ISA08)" help="Comma separated. Files with these ids belong to the partner."><input value={f.isa} onChange={e => setF({ ...f, isa: e.target.value })} /></Field>
          <Field label="GS ids (GS02 / GS03)"><input value={f.gs} onChange={e => setF({ ...f, gs: e.target.value })} /></Field>
          <Field label="AS2 ids"><input value={f.as2} onChange={e => setF({ ...f, as2: e.target.value })} /></Field>
          <Field label="Accepted file types"><input value={f.ext} onChange={e => setF({ ...f, ext: e.target.value })} /></Field>
          <Field label="Uploads in test go to">{sel('test')}</Field>
          <Field label="Uploads in production go to">{sel('prod')}</Field>
          <Field label="Largest upload (MB)"><input type="number" min={0.01} step="0.1" value={f.mb} onChange={e => setF({ ...f, mb: e.target.value })} /></Field>
        </div>
        <h4 style={{ margin: 0 }}>Service levels</h4>
        <div className="grid2">
          <Field label="Acknowledged within (minutes)"><input type="number" min={1} value={f.ack} onChange={e => setF({ ...f, ack: e.target.value })} placeholder="no target" /></Field>
          <Field label="Errors below (%)"><input type="number" min={0} step="0.1" value={f.err} onChange={e => setF({ ...f, err: e.target.value })} placeholder="no target" /></Field>
          <Field label="Orders and claims on time (%)"><input type="number" min={0} max={100} value={f.onTime} onChange={e => setF({ ...f, onTime: e.target.value })} placeholder="no target" /></Field>
        </div>
        <ErrorText error={error} />
        <button className="primary">Save</button>
      </form>
    </Modal>
  )
}

function PartnerDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { can } = useAuth()
  const d = useAsync(() => api<Detail>(`/api/portal-partners/${id}`), [id])
  const [invite, setInvite] = useState('')
  const [temp, setTemp] = useState<string | null>(null)
  async function act(fn: () => Promise<unknown>, ok: string) { try { await fn(); toast.success(ok); d.reload() } catch (e) { toast.error((e as Error).message) } }
  const p = d.data?.partner
  const period = (x: P) => <tr key={x.days}><td>Last {x.days} days</td><td className="num">{x.messages}</td><td className={x.ackMet ? '' : 'bad-text'}>{x.ackOnTimePercent ?? '-'}</td><td className={x.errorMet ? '' : 'bad-text'}>{x.errorPercent}%</td><td className={x.onTimeMet ? '' : 'bad-text'}>{x.onTimePercent ?? '-'}</td></tr>
  return (
    <Drawer title={p?.name ?? 'Partner'} onClose={onClose}>
      <ErrorText error={d.error} />
      {d.data && p && <div className="stack" data-testid="portal-partner-detail">
        <div className="row"><span className={`pill ${p.stage === 'production' ? 'good' : 'warn'}`}>{p.stage}</span><span className="small muted">set up by {p.createdBy}{p.requestedAt ? ` · production requested by ${p.requestedBy} ${fmt(p.requestedAt)}` : ''}{p.approvedAt ? ` · approved by ${p.approvedBy}` : ''}</span></div>
        {can('Admin') && <div className="row">
          {p.stage === 'test' && <button className="primary" disabled={!d.data.onboarding.ready} onClick={() => act(() => api(`/api/portal-partners/${id}/approve`, { body: {} }), 'Partner is in production.')}>Approve production</button>}
          {p.stage === 'production' && <button className="danger" onClick={() => { if (confirm('Move the partner back to test?')) act(() => api(`/api/portal-partners/${id}/rollback`, { body: {} }), 'Back to test.') }}>Roll back to test</button>}
        </div>}
        <h4 style={{ margin: 0 }}>Onboarding</h4>
        <div className="stack" data-testid="portal-partner-checklist">{d.data.onboarding.items.map(i => <label key={i.key} className="check">
          <input type="checkbox" checked={i.done} disabled={!can('Editor')} onChange={e => act(() => api(`/api/portal-partners/${id}/onboarding`, { method: 'PUT', body: { item: i.key, done: e.target.checked } }), 'Checklist updated.')} /> {i.label}{!i.required && <span className="small muted"> (if used)</span>}{i.at && <span className="small muted"> · {fmt(i.at)}</span>}</label>)}</div>
        <h4 style={{ margin: 0 }}>Portal users</h4>
        <table className="dense"><thead><tr><th>E-mail</th><th>Two-step</th><th>Last sign-in</th><th></th></tr></thead>
          <tbody>{d.data.users.map(u => <tr key={u.id}><td className="small">{u.email}{!u.enabled && <span className="pill sm">disabled</span>}</td><td className="small">{u.mfaEnabled ? 'on' : 'not yet'}</td><td className="small">{u.lastLoginAt ? fmt(u.lastLoginAt) : 'never'}</td>
            <td className="row">{can('Admin') && <>
              <button className="sm" onClick={() => act(() => api(`/api/portal-partners/${id}/users/${u.id}/enabled?enabled=${!u.enabled}`, { method: 'PUT', body: {} }), u.enabled ? 'Disabled.' : 'Enabled.')}>{u.enabled ? 'Disable' : 'Enable'}</button>
              <button className="sm" onClick={async () => { try { const r = await api<{ temporaryPassword: string }>(`/api/portal-partners/${id}/users/${u.id}/reset`, { body: {} }); setTemp(r.temporaryPassword); d.reload() } catch (e) { toast.error((e as Error).message) } }}>Reset</button></>}</td></tr>)}</tbody></table>
        {can('Admin') && <div className="row"><input value={invite} onChange={e => setInvite(e.target.value)} placeholder="partner.person@example.com" aria-label="Invite e-mail" style={{ maxWidth: 280 }} />
          <button disabled={!invite} onClick={async () => { try { const r = await api<{ temporaryPassword: string }>(`/api/portal-partners/${id}/users`, { body: { email: invite } }); setTemp(r.temporaryPassword); setInvite(''); d.reload() } catch (e) { toast.error((e as Error).message) } }}>Invite</button></div>}
        {temp && <div className="notice" data-testid="partner-temp-password">Temporary password (shown once, give it to the person directly): <code className="mono">{temp}</code>. At the first sign-in they choose a password and set up two-step sign-in.</div>}
        <h4 style={{ margin: 0 }}>Service levels</h4>
        <table className="dense"><thead><tr><th>Period</th><th className="num">Files</th><th>Acknowledged in time %</th><th>Errors</th><th>On time %</th></tr></thead><tbody>{period(d.data.slos.last7)}{period(d.data.slos.last30)}</tbody></table>
      </div>}
    </Drawer>
  )
}
