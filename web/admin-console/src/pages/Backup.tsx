import { useState } from 'react'
import { api, type MappingSummary } from '../api'
import { toast } from '../components/Toast'
import { ErrorText, PageHead, useAsync } from '../ui'

type Restored = { channels: number; mappings: number; codeTemplates: number; skipped: number }
type Compared = { total: number; same: number; different: number; results: { name: string; match: boolean; firstDifference?: string; error?: string }[] }

export function Backup() {
  const [error, setError] = useState<string | null>(null)
  const [restored, setRestored] = useState<Restored | null>(null)
  const [busy, setBusy] = useState(false)

  async function download() {
    setError(null)
    try {
      const data = await api<unknown>('/api/backup')
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
      const a = document.createElement('a')
      a.href = url; a.download = `nexbridge-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click()
      URL.revokeObjectURL(url)
      toast.success('Backup downloaded.')
    } catch (e) { setError((e as Error).message) }
  }
  function upload(file: File) {
    const r = new FileReader()
    r.onload = async () => {
      setError(null); setBusy(true); setRestored(null)
      try {
        const res = await api<Restored>('/api/backup/restore', { body: JSON.parse(String(r.result)) })
        setRestored(res); toast.success('Restore finished.')
      } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
    }
    r.readAsText(file)
  }

  return (
    <>
      <PageHead title="Backup and shadow check" />
      <div className="card stack" data-testid="backup-card">
        <h3>Backup</h3>
        <p className="muted">Downloads all channels, mappings and the code library of this tenant as one file. Passwords and keys are not included, so type them in again after a restore.</p>
        <div className="row"><button className="primary" onClick={download}>Download backup</button></div>
        <h3>Restore</h3>
        <p className="muted">Adds what is missing. Items that already exist are left as they are. Channels come back switched off and mappings come back as drafts.</p>
        <input type="file" accept=".json,application/json" disabled={busy} onChange={e => { const f = e.target.files?.[0]; if (f) upload(f) }} />
        {restored && <div className="small">Added {restored.channels} channel(s), {restored.mappings} mapping(s), {restored.codeTemplates} code template(s). Skipped {restored.skipped}.</div>}
        <ErrorText error={error} />
      </div>
      <Shadow />
    </>
  )
}

function Shadow() {
  const { data } = useAsync(() => api<MappingSummary[]>('/api/mappings'), [])
  const [id, setId] = useState('')
  const [input, setInput] = useState('')
  const [expected, setExpected] = useState('')
  const [res, setRes] = useState<Compared | null>(null)
  const [error, setError] = useState<string | null>(null)
  async function run() {
    setError(null); setRes(null)
    try { setRes(await api<Compared>('/api/mappings/shadow-compare', { body: { mappingId: id, cases: [{ name: 'sample', input, expected }] } })) }
    catch (e) { setError((e as Error).message) }
  }
  return (
    <div className="card stack" data-testid="shadow-card">
      <h3>Shadow check against your old system</h3>
      <p className="muted">Paste a message that went into Mirth and the output Mirth produced for it. NexBridge runs the same input through a mapping and shows the first difference. Line endings and spaces at the end of a line are ignored.</p>
      <select value={id} onChange={e => setId(e.target.value)} aria-label="Mapping">
        <option value="">Choose a mapping...</option>
        {(data ?? []).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
      <textarea className="code" rows={5} placeholder="Input message" value={input} onChange={e => setInput(e.target.value)} spellCheck={false} />
      <textarea className="code" rows={5} placeholder="Output the old system produced" value={expected} onChange={e => setExpected(e.target.value)} spellCheck={false} />
      <div className="row"><button className="primary" disabled={!id || !input || !expected} onClick={run}>Compare</button></div>
      <ErrorText error={error} />
      {res && res.results.map(r => (
        <div key={r.name} className={r.match ? 'tag ok' : 'small'} data-testid="shadow-result">
          {r.match ? 'Same output.' : r.error ? `Could not run: ${r.error}` : `Different: ${r.firstDifference}`}
        </div>
      ))}
    </div>
  )
}
