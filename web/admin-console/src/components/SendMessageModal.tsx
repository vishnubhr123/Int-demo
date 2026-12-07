import { useState } from 'react'
import { api, type Channel } from '../api'
import { ErrorText, Field, Modal, useAsync } from '../ui'
import { formatContent, detectKind } from './MessageContent'

interface SendResult { messageId: string; status: string; error?: string | null }
interface Sent { name: string; result?: SendResult; error?: string }

/**
 * Mirth "Send Message": puts a message into a running channel by hand, as if its source had received it.
 * Paste text or pick files (each file is its own message), add source map values, send it several times for a test.
 */
export function SendMessageModal({ channelId, channelName, onClose, onOpen }: {
  channelId?: string; channelName?: string; onClose: () => void; onOpen?: (messageId: string, channelId: string) => void
}) {
  const channels = useAsync(() => (channelId ? Promise.resolve([] as Channel[]) : api<Channel[]>('/api/channels')), [channelId])
  const running = (channels.data ?? []).filter(c => c.state?.state === 'DEPLOYED')
  const [target, setTarget] = useState(channelId ?? '')
  const [text, setText] = useState('')
  const [files, setFiles] = useState<{ name: string; text: string; map?: Record<string, string> }[]>([])
  const [map, setMap] = useState<{ k: string; v: string }[]>([])
  const [times, setTimes] = useState(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState<Sent[]>([])
  const chosen = channelId ?? target
  const name = channelName ?? (channels.data ?? []).find(c => c.id === chosen)?.name ?? ''

  async function pick(list: FileList | null) {
    if (!list || list.length === 0) return
    const read = await Promise.all(Array.from(list).slice(0, 50).map(async f => ({ name: f.name, text: await f.text() })))
    // a file from "Export" in the Message browser: each message is sent again with its source map (Mirth's Import Messages)
    const imported: { name: string; text: string; map?: Record<string, string> }[] = []
    for (const f of read) {
      if (!f.name.toLowerCase().endsWith('.json')) continue
      try {
        const j = JSON.parse(f.text) as { format?: string; messages?: { id: string; raw?: string | null; sourceMap?: Record<string, string> }[] }
        if (j.format === 'nexbridge-messages' && Array.isArray(j.messages))
          for (const m of j.messages) if (m.raw) imported.push({ name: `${f.name} · ${m.id.slice(0, 8)}`, text: m.raw, map: Object.fromEntries(Object.entries(m.sourceMap ?? {}).filter(([k]) => !['source', 'sentBy'].includes(k) && /^[A-Za-z_][\w.\-]{0,63}$/.test(k)).slice(0, 18)) })
      } catch { /* not an export: sent as it is */ }
    }
    if (imported.length) { setFiles(imported.slice(0, 1000)); setText(''); return }
    if (read.length === 1) { setText(read[0].text); setFiles([]) } else { setFiles(read); setText('') }
  }

  async function send() {
    setError(null); setSent([]); setBusy(true)
    const sourceMap = Object.fromEntries(map.filter(r => r.k.trim()).map(r => [r.k.trim(), r.v]))
    const items: { name: string; text: string; map?: Record<string, string> }[] = files.length ? files : [{ name: 'message', text }]
    const out: Sent[] = []
    try {
      for (const it of items) {
        for (let i = 0; i < Math.max(1, Math.min(100, times)); i++) {
          try {
            const r = await api<SendResult>(`/api/channels/${chosen}/send`, { body: { content: it.text, sourceMap: { ...(it.map ?? (files.length ? { originalFilename: it.name } : {})), ...sourceMap } } })
            out.push({ name: it.name + (times > 1 ? ` #${i + 1}` : ''), result: r })
          } catch (e) { out.push({ name: it.name, error: (e as Error).message }) }
          setSent([...out])
        }
      }
    } finally { setBusy(false) }
  }

  const ready = !!chosen && (files.length > 0 || text.length > 0)
  return (
    <Modal title={name ? `Send a message to ${name}` : 'Send a message'} onClose={onClose} wide>
      <div className="stack" data-testid="send-message">
        <p className="muted small">The message goes through the channel's preprocessor, filter, transformer and destinations as if the source had received it. It is marked as sent by hand.</p>
        {!channelId && (
          <Field label="Channel" help="Only running channels can take a message.">
            <select value={target} onChange={e => setTarget(e.target.value)} aria-label="Channel">
              <option value="">Choose a channel…</option>
              {running.sort((a, b) => a.name.localeCompare(b.name)).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
        )}
        {files.length === 0 ? (
          <>
            <textarea className="code" rows={12} value={text} onChange={e => setText(e.target.value)} placeholder="Paste an X12, EDIFACT, HL7, XML, JSON or CSV message, or choose files below" spellCheck={false} aria-label="Message" />
            <div className="row small muted">
              {text && <span>{detectKind(text).toUpperCase()} · {text.length.toLocaleString()} characters</span>}
              {text && detectKind(text) !== 'text' && <button type="button" className="sm" onClick={() => setText(t => formatContent(t))} title="Only for reading. EDI segment line breaks are usually fine; check your channel before sending a formatted XML or JSON.">Format for reading</button>}
            </div>
          </>
        ) : (
          <div className="card small">{files.length} message(s) chosen; each is processed on its own (from a file, its name is in the source map as originalFilename; from an export, its saved source map is used). <button className="sm" onClick={() => setFiles([])}>Clear</button>
            <ul>{files.slice(0, 8).map(f => <li key={f.name}>{f.name} · {f.text.length.toLocaleString()} characters</li>)}{files.length > 8 && <li>…</li>}</ul>
          </div>
        )}
        <div className="row">
          <input type="file" multiple onChange={e => pick(e.target.files)} aria-label="Choose files" />
          <label className="small">Send each <input type="number" min={1} max={100} value={times} onChange={e => setTimes(Number(e.target.value) || 1)} style={{ width: 70 }} aria-label="Times" /> time(s)</label>
        </div>
        <details>
          <summary>Source map values ({map.filter(r => r.k).length})</summary>
          <p className="small muted">For scripts and filters that read sourceMap.get('…'), for example originalFilename.</p>
          {map.map((r, i) => (
            <div className="row" key={i}>
              <input placeholder="name" value={r.k} onChange={e => setMap(m => m.map((x, j) => (j === i ? { ...x, k: e.target.value } : x)))} aria-label="Source map name" style={{ width: 200 }} />
              <input placeholder="value" value={r.v} onChange={e => setMap(m => m.map((x, j) => (j === i ? { ...x, v: e.target.value } : x)))} aria-label="Source map value" style={{ flex: 1 }} />
              <button className="sm" onClick={() => setMap(m => m.filter((_, j) => j !== i))} aria-label="Remove">×</button>
            </div>
          ))}
          <button className="sm" disabled={map.length >= 20} onClick={() => setMap(m => [...m, { k: '', v: '' }])}>Add value</button>
        </details>
        <div className="row">
          <button className="primary" disabled={!ready || busy} onClick={send}>{busy ? 'Processing…' : 'Process message'}</button>
          <button onClick={onClose}>Close</button>
        </div>
        <ErrorText error={error} />
        {sent.length > 0 && (
          <table className="dense" data-testid="send-results">
            <thead><tr><th>Message</th><th>Result</th><th></th></tr></thead>
            <tbody>{sent.map((s, i) => (
              <tr key={i}>
                <td className="small">{s.name}</td>
                <td className={s.error || s.result?.error ? 'small bad-text' : 'small'}>{s.error ?? `${s.result!.status}${s.result!.error ? ': ' + s.result!.error : ''}`}</td>
                <td>{s.result && onOpen && <button className="sm" onClick={() => onOpen(s.result!.messageId, chosen)}>View message</button>}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </Modal>
  )
}
