import { useState } from 'react'
import { authHeaders } from '../api'
import { toast } from './Toast'
import { Badge, ErrorText, Modal } from '../ui'

interface FoundChannel { name: string; complete: boolean; warnings: string[]; unsupported: string[]; configKeys: string[]; source: string; destinations: string[] }
interface Created { name: string; created: boolean; id?: string; reason?: string }
interface FileResult { file: string; kind: string; error?: string | null; channels: FoundChannel[]; created: Created[]; notes: string[] }
interface Result { created: boolean; channelsFound: number; channelsCreated: number; files: FileResult[] }

const kinds: Record<string, string> = {
  'mirth-channels': 'Mirth channels', 'mirth-code-templates': 'Mirth code templates', 'mirth-alerts': 'Mirth alerts',
  nexbridge: 'NexBridge channel', 'nexbridge-backup': 'NexBridge backup', xml: 'XML', json: 'JSON', unknown: 'unknown',
}

async function send(files: File[], create: boolean): Promise<Result> {
  const form = new FormData()
  for (const f of files) form.append('files', f, f.name)
  const r = await fetch(`/api/import/files?create=${create}`, { method: 'POST', headers: authHeaders(), body: form })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.error ?? `Import failed (${r.status})`)
  return d
}

/** Imports channels from any files: Mirth exports (XML), NexBridge channel files and backups (JSON), and ZIP files of them. */
export function ImportFiles({ files, onClose, onDone }: { files: File[]; onClose: () => void; onDone: (firstId?: string) => void }) {
  const [res, setRes] = useState<Result | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [started, setStarted] = useState(false)
  async function run(create: boolean) {
    setBusy(true); setError(null)
    try {
      const r = await send(files, create)
      setRes(r)
      if (create) {
        toast.success(`${r.channelsCreated} channel(s) created, switched off.`)
        onDone(r.files.flatMap(f => f.created).find(c => c.created)?.id)
      }
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  if (!started) { setStarted(true); void run(false) }
  const creatable = res?.files.some(f => f.channels.length > 0 || f.notes.length > 0) ?? false
  return (
    <Modal title={`Import ${files.length} file(s)`} onClose={onClose} wide>
      <div className="stack" data-testid="import-result">
        <p className="small muted">Each file is recognised by its content: Mirth channel, channel group or server backup exports (with code templates and alerts), NexBridge channel files and backups, and ZIP files holding any of these. Nothing is created until you press Create; channels come in switched off.</p>
        {busy && !res && <p>Reading the files…</p>}
        <ErrorText error={error} />
        {res && (
          <>
            <div className="small"><strong>{res.channelsFound}</strong> channel(s) found in {res.files.length} file(s){res.created ? `, ${res.channelsCreated} created` : ''}.</div>
            <div className="table-scroll"><table className="dense">
              <thead><tr><th>File</th><th>Type</th><th>Found</th><th>Result</th></tr></thead>
              <tbody>{res.files.map((f, i) => (
                <tr key={i}>
                  <td className="small mono">{f.file}</td>
                  <td>{kinds[f.kind] ?? f.kind}</td>
                  <td className="small">
                    {f.channels.map((c, k) => (
                      <div key={k}><strong>{c.name}</strong> {c.unsupported.length ? <Badge status="ERROR" /> : c.complete ? <Badge status="SENT" /> : <Badge status="QUEUED" />}
                        <span className="muted"> {c.source} → {c.destinations.join(', ') || 'no destination'}</span>
                        {c.unsupported.length > 0 && <div className="diff-fail">{c.unsupported.join(' ')}</div>}
                        {c.warnings.length > 0 && <div className="muted">{c.warnings.slice(0, 3).join(' ')}{c.warnings.length > 3 ? ` (+${c.warnings.length - 3} more)` : ''}</div>}
                        {c.configKeys.length > 0 && <div className="muted">Configuration values to enter: {c.configKeys.join(', ')}</div>}
                      </div>
                    ))}
                    {f.notes.map((n, k) => <div key={k}>{n}</div>)}
                  </td>
                  <td className="small">
                    {f.error && <span className="diff-fail">{f.error}</span>}
                    {f.created.map((c, k) => <div key={k}>{c.created ? `Created "${c.name}"` : `Not created: ${c.reason}`}</div>)}
                  </td>
                </tr>
              ))}</tbody>
            </table></div>
          </>
        )}
        <div className="row">
          {!res?.created && <button className="primary" disabled={busy || !creatable} onClick={() => run(true)}>Create</button>}
          <button onClick={onClose}>{res?.created ? 'Close' : 'Cancel'}</button>
        </div>
      </div>
    </Modal>
  )
}
