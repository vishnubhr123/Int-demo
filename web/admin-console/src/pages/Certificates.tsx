import { useMemo, useState, type FormEvent } from 'react'
import type { ColDef } from 'ag-grid-community'
import { api } from '../api'
import { useAuth } from '../auth'
import { dateCol, linkCol, plainCol, tagCol } from '../components/grid/columns'
import { LpGrid } from '../components/grid/LpGrid'
import { Icon } from '../components/Icon'
import { toast } from '../components/Toast'
import { ErrorText, Field, Modal, PageHead, useAsync } from '../ui'

interface Cert {
  id: string; name: string; kind: 'client' | 'ca'; subject: string; issuer: string; thumbprint: string; notBefore?: string; notAfter?: string
  hasPrivateKey: boolean; description: string; updatedBy: string; updatedAt: string; expiresInDays?: number | null; usedBy: string[]
}

/** Certificate store (Mirth SSL Manager): client certificates for mutual TLS and CA certificates to trust, kept once and used by name in channels. */
export function Certificates() {
  const { can } = useAuth()
  const list = useAsync(() => api<Cert[]>('/api/certificates'), [])
  const [editing, setEditing] = useState<Partial<Cert> | null>(null)
  const cols = useMemo<ColDef<Cert>[]>(() => [
    linkCol<Cert>({ colId: 'name', headerName: 'Name', field: 'name', onOpen: c => can('Admin') && setEditing(c) }),
    plainCol<Cert>({ colId: 'kind', headerName: 'Kind', valueGetter: p => (p.data?.kind === 'client' ? 'Client certificate (our identity)' : 'Trusted CA') }),
    plainCol<Cert>({ colId: 'subject', headerName: 'Issued to', field: 'subject', flex: 2, minWidth: 220 }),
    dateCol<Cert>({ colId: 'notAfter', headerName: 'Valid until', field: 'notAfter' }),
    tagCol<Cert>({ colId: 'state', headerName: 'State', valueGetter: p => { const d = p.data?.expiresInDays; return d == null ? '' : d < 0 ? 'EXPIRED' : d < 30 ? 'EXPIRING' : 'VALID' }, options: ['VALID', 'EXPIRING', 'EXPIRED'] }),
    plainCol<Cert>({ colId: 'used', headerName: 'Used by', valueGetter: p => p.data?.usedBy.join(', ') || 'not used' }),
  ], [can])
  const expiring = (list.data ?? []).filter(c => c.expiresInDays != null && c.expiresInDays < 30)
  return (
    <>
      <PageHead title="Certificates">{can('Admin') && <button className="primary" onClick={() => setEditing({ kind: 'client', name: '' })}><Icon name="plus" size={16} /> Add certificate</button>}</PageHead>
      <p className="muted small">Certificates kept here are chosen by name on HTTP, REST, SOAP and FHIR connectors (&quot;Client certificate from the store&quot;, &quot;Trusted CA from the store&quot;). Replace a renewed certificate here once and every channel that uses it restarts with the new one.</p>
      {expiring.length > 0 && <div className="error" data-testid="cert-expiring">{expiring.map(c => `${c.name} ${c.expiresInDays! < 0 ? 'has expired' : `expires in ${c.expiresInDays} days`}`).join('; ')}. Replace {expiring.length === 1 ? 'it' : 'them'} before partners refuse the connection.</div>}
      <ErrorText error={list.error} />
      <LpGrid<Cert> columns={cols} rows={list.data ?? []} rowId={c => c.id} loading={list.loading} storageKey="certificates" showFilters
        onRowClick={c => can('Admin') && setEditing(c)}
        rowActions={() => [
          { label: 'Replace', icon: 'refresh', hidden: !can('Admin'), onClick: c => setEditing(c) },
          { label: 'Delete', danger: true, hidden: !can('Admin'), onClick: async c => { if (!confirm(`Delete certificate ${c.name}?`)) return; try { await api(`/api/certificates/${c.id}`, { method: 'DELETE' }); toast.success('Certificate deleted.'); list.reload() } catch (e) { toast.error((e as Error).message) } } },
        ]}
        empty={{ title: 'No certificates', text: 'Add a client certificate when a partner asks for mutual TLS, or a CA certificate when their server uses a private certificate authority.' }} />
      {editing && <CertForm initial={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); toast.success('Certificate saved.'); list.reload() }} />}
    </>
  )
}

function CertForm({ initial, onClose, onDone }: { initial: Partial<Cert>; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(initial.name ?? '')
  const [kind, setKind] = useState<'client' | 'ca'>(initial.kind ?? 'client')
  const [content, setContent] = useState('')
  const [password, setPassword] = useState(initial.id ? '********' : '')
  const [description, setDescription] = useState(initial.description ?? '')
  const [error, setError] = useState<string | null>(null)
  async function pick(f: File | undefined) {
    if (!f) return
    if (kind === 'client') {
      const bytes = new Uint8Array(await f.arrayBuffer())
      let bin = ''
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
      setContent(btoa(bin))
    } else setContent(await f.text())
  }
  async function submit(e: FormEvent) {
    e.preventDefault(); setError(null)
    const body = { name, kind, content: content || null, password: kind === 'client' ? password : '', description }
    try {
      if (initial.id) await api(`/api/certificates/${initial.id}`, { method: 'PUT', body }); else await api('/api/certificates', { body })
      onDone()
    } catch (err) { setError((err as Error).message) }
  }
  return (
    <Modal title={initial.id ? `Replace ${initial.name}` : 'Add certificate'} onClose={onClose}>
      <form className="stack" onSubmit={submit} data-testid="cert-form">
        <Field label="Name *" help="Channels refer to the certificate by this name."><input required value={name} onChange={e => setName(e.target.value)} placeholder="acme-partner-mtls" /></Field>
        <Field label="Kind"><select value={kind} onChange={e => { setKind(e.target.value as 'client' | 'ca'); setContent('') }} disabled={!!initial.id}>
          <option value="client">Client certificate with private key (PFX / P12): proves who we are</option>
          <option value="ca">CA certificate (PEM): trust servers whose certificate it issued</option></select></Field>
        {initial.id && <p className="small muted">Now: {initial.subject}, valid until {initial.notAfter?.slice(0, 10)}. Leave the file empty to only change the name or description.</p>}
        <Field label={kind === 'client' ? 'PFX file' : 'CA certificate file (.pem, .crt)'}><input type="file" accept={kind === 'client' ? '.pfx,.p12' : '.pem,.crt,.cer'} onChange={e => pick(e.target.files?.[0])} /></Field>
        {kind === 'ca' && <Field label="Or paste the PEM text"><textarea rows={5} className="code" value={content} onChange={e => setContent(e.target.value)} placeholder="-----BEGIN CERTIFICATE-----" /></Field>}
        {kind === 'client' && <Field label="PFX password"><input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" /></Field>}
        <Field label="Description"><input value={description} onChange={e => setDescription(e.target.value)} /></Field>
        <ErrorText error={error} />
        <button className="primary" disabled={!name.trim() || (!initial.id && !content)}>Save</button>
      </form>
    </Modal>
  )
}
