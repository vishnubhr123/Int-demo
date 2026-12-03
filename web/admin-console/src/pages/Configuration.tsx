import { useMemo, useState } from 'react'
import type { ColDef, ICellRendererParams } from 'ag-grid-community'
import { api } from '../api'
import { useAuth } from '../auth'
import { dateCol, plainCol, textCol } from '../components/grid/columns'
import { LpGrid } from '../components/grid/LpGrid'
import { Icon } from '../components/Icon'
import { Tag, TONE } from '../components/Tag'
import { toast } from '../components/Toast'
import { ErrorText, Field, Modal, PageHead, useAsync } from '../ui'

interface Value { key: string; value: string; secret: boolean; description: string; updatedBy: string; updatedAt: string }
const MASK = '********'

function Editor({ initial, onClose, onSaved }: { initial: Partial<Value>; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState({ key: initial.key ?? '', value: initial.value ?? '', secret: initial.secret ?? false, description: initial.description ?? '' })
  const [error, setError] = useState<string | null>(null)
  const isNew = !initial.key
  async function save() {
    setError(null)
    try { await api('/api/config', { method: 'PUT', body: v }); toast.success('Saved.'); onSaved() } catch (e) { setError((e as Error).message) }
  }
  return (
    <Modal title={isNew ? 'New value' : `Edit ${v.key}`} onClose={onClose}>
      <div className="stack" data-testid="config-editor">
        <Field label="Name *" help="Channels use it as {{cfg.NAME}}; scripts use configurationMap.get('NAME') or $cfg('NAME')."><input value={v.key} disabled={!isNew} onChange={e => setV({ ...v, key: e.target.value.trim() })} placeholder="SFTP.host" /></Field>
        <Field label="Value"><input type={v.secret ? 'password' : 'text'} value={v.value} onChange={e => setV({ ...v, value: e.target.value })} autoComplete="off" onFocus={e => { if (e.target.value === MASK) setV({ ...v, value: '' }) }} /></Field>
        <label className="check"><input type="checkbox" checked={v.secret} onChange={e => setV({ ...v, secret: e.target.checked })} /> This is a password or key (never shown again)</label>
        <Field label="What is it for?"><input value={v.description} onChange={e => setV({ ...v, description: e.target.value })} /></Field>
        <ErrorText error={error} />
        <div className="row"><button className="primary" onClick={save} disabled={!v.key}>Save</button><button onClick={onClose}>Cancel</button></div>
      </div>
    </Modal>
  )
}

export function Configuration() {
  const { can } = useAuth()
  const admin = can('Admin')
  const { data, error, loading, reload } = useAsync(() => api<Value[]>('/api/config'), [])
  const [edit, setEdit] = useState<Partial<Value> | null>(null)
  const cols = useMemo<ColDef<Value>[]>(() => [
    textCol<Value>({ colId: 'key', headerName: 'Name', field: 'key', minWidth: 200, cellRenderer: (p: ICellRendererParams<Value>) => <code>{p.value}</code> }),
    plainCol<Value>({ colId: 'value', headerName: 'Value', field: 'value', flex: 2 }),
    { colId: 'secret', headerName: 'Kind', field: 'secret', width: 130, cellRenderer: (p: ICellRendererParams<Value>) => p.data?.secret ? <Tag label="Secret" color={TONE.warning} /> : <Tag label="Setting" color={TONE.neutral} /> },
    plainCol<Value>({ colId: 'description', headerName: 'What it is for', field: 'description', flex: 2 }),
    dateCol<Value>({ colId: 'updatedAt', headerName: 'Changed', field: 'updatedAt' }),
  ], [])
  async function apply() {
    try { const r = await api<{ restarted: number; note?: string }>('/api/config/apply', { method: 'POST', body: {} }); toast.success(r.note ?? `${r.restarted} running channel(s) restarted with the new values.`) }
    catch (e) { toast.error((e as Error).message) }
  }
  return (
    <>
      <PageHead title="Configuration">
        {admin && <button onClick={apply} title="Connector settings read these values when a channel starts"><Icon name="refresh" size={16} /> Restart channels to use changes</button>}
        {admin && <button className="primary" onClick={() => setEdit({})}><Icon name="plus" size={16} /> New value</button>}
      </PageHead>
      <p className="muted">Values that differ between test and production, such as server names, folders and passwords. This replaces Mirth's configuration map and the properties file a deploy script loads into <code>globalMap.get('props')</code>. Scripts see changes within a few seconds; connector settings see them when the channel restarts.</p>
      <ErrorText error={error} />
      <LpGrid<Value> columns={cols} rows={data ?? []} rowId={r => r.key} loading={loading} storageKey="config" onRefresh={reload}
        onRowClick={admin ? r => setEdit(r) : undefined}
        rowActions={admin ? r => [
          { label: 'Edit', icon: 'gear', onClick: () => setEdit(r) },
          { label: 'Delete', danger: true, onClick: async () => { if (confirm(`Delete ${r.key}? Channels that use it will not start.`)) { await api(`/api/config/${encodeURIComponent(r.key)}`, { method: 'DELETE' }); reload() } } },
        ] : undefined}
        empty={{ title: 'No values yet', text: 'Imported Mirth channels list the values they need. Add them here before starting those channels.' }} />
      {edit && <Editor initial={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); reload() }} />}
    </>
  )
}
