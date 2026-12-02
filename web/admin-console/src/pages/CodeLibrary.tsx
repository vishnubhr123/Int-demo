import { useMemo, useState, type FormEvent } from 'react'
import type { ColDef } from 'ag-grid-community'
import { api } from '../api'
import { useAuth } from '../auth'
import { dateCol, linkCol, plainCol, tagCol, textCol } from '../components/grid/columns'
import { LpGrid } from '../components/grid/LpGrid'
import { Icon } from '../components/Icon'
import { Tabs } from '../components/Tabs'
import { toast } from '../components/Toast'
import { ErrorText, Field, Modal, PageHead, useAsync } from '../ui'

interface Template { id: string; name: string; description: string; code: string; enabled: boolean; updatedBy: string; updatedAt: string }

const STARTER = `// Functions defined here can be used in every JavaScript filter and transformer of this company.
function money(cents) {
  return (Number(cents) / 100).toFixed(2);
}
`

export function CodeLibrary() {
  const { can } = useAuth()
  const { data, error, reload, loading } = useAsync(() => api<Template[]>('/api/code-library'), [])
  const [editing, setEditing] = useState<Partial<Template> | null>(null)
  const [filters, setFilters] = useState(true)
  const cols = useMemo<ColDef<Template>[]>(() => [
    linkCol<Template>({ colId: 'name', headerName: 'Name', field: 'name', onOpen: r => setEditing(r), minWidth: 240 }),
    textCol<Template>({ colId: 'desc', headerName: 'What it does', field: 'description', flex: 2 }),
    tagCol<Template>({ colId: 'status', headerName: 'Status', valueGetter: p => (p.data?.enabled ? 'ACTIVE' : 'DISABLED'), options: ['ACTIVE', 'DISABLED'] }),
    plainCol<Template>({ colId: 'by', headerName: 'Changed by', field: 'updatedBy' }),
    dateCol<Template>({ colId: 'at', headerName: 'Changed', field: 'updatedAt' }),
  ], [])
  return (
    <>
      <PageHead title="Code library">{can('Editor') && <button className="primary" onClick={() => setEditing({ code: STARTER, enabled: true })}><Icon name="plus" size={16} /> New function set</button>}</PageHead>
      <ErrorText error={error} />
      <Tabs active="all" onChange={() => {}} filtersOn={filters} onToggleFilters={() => setFilters(f => !f)} tabs={[{ key: 'all', label: 'Shared JavaScript', count: data?.length ?? null }]}
        right={<span className="small muted" style={{ padding: '0 8px' }}>Write a function once, use it in every filter and transformer. Changes apply within a few seconds.</span>} />
      <LpGrid<Template> columns={cols} rows={data ?? []} rowId={r => r.id} loading={loading} showFilters={filters} storageKey="library" onRowClick={r => setEditing(r)}
        empty={{ title: 'Nothing here yet', text: 'Put shared helper functions here, for example date or price conversions.' }} />
      {editing && <Editor initial={editing} canEdit={can('Editor')} canDelete={can('Admin')} onClose={() => setEditing(null)} onDone={() => { setEditing(null); toast.success('Code library saved.'); reload() }} />}
    </>
  )
}
function Editor({ initial, canEdit, canDelete, onClose, onDone }: { initial: Partial<Template>; canEdit: boolean; canDelete: boolean; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ name: '', description: '', code: '', enabled: true, ...initial })
  const [error, setError] = useState<string | null>(null)
  async function submit(e: FormEvent) {
    e.preventDefault(); setError(null)
    try {
      if (initial.id) await api(`/api/code-library/${initial.id}`, { method: 'PUT', body: f }); else await api('/api/code-library', { body: f })
      onDone()
    } catch (err) { setError((err as Error).message) }
  }
  return (
    <Modal title={initial.id ? 'Edit shared functions' : 'New shared functions'} onClose={onClose} wide>
      <form className="stack" onSubmit={submit}>
        <fieldset className="plain stack" disabled={!canEdit}>
          <div className="grid2">
            <Field label="Name *"><input required value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="What it does"><input value={f.description} onChange={e => setF({ ...f, description: e.target.value })} /></Field>
          </div>
          <Field label="JavaScript *" help="Define functions or constants. The code is checked when you save.">
            <textarea className="code" rows={16} required value={f.code} onChange={e => setF({ ...f, code: e.target.value })} spellCheck={false} />
          </Field>
          <label className="check"><input type="checkbox" checked={f.enabled} onChange={e => setF({ ...f, enabled: e.target.checked })} /> Switched on</label>
        </fieldset>
        <ErrorText error={error} />
        <div className="row">
          {canEdit && <button className="primary">Save</button>}
          {initial.id && canDelete && <button type="button" className="danger" onClick={async () => { if (confirm('Delete this entry? Scripts that call its functions will fail.')) { await api(`/api/code-library/${initial.id}`, { method: 'DELETE' }); onDone() } }}>Delete</button>}
        </div>
      </form>
    </Modal>
  )
}
