import { useMemo, useState } from 'react'
import { toast } from './Toast'

export type ContentKind = 'x12' | 'edifact' | 'hl7' | 'xml' | 'json' | 'text'

/** What kind of message the text is, from its first characters. */
export function detectKind(text: string): ContentKind {
  const t = text.trimStart()
  if (t.startsWith('ISA') && t.length > 105) return 'x12'
  if (t.startsWith('UNA') || t.startsWith('UNB')) return 'edifact'
  if (t.startsWith('MSH') || t.startsWith('FHS') || t.startsWith('BHS')) return 'hl7'
  if (t.startsWith('<')) return 'xml'
  if (t.startsWith('{') || t.startsWith('[')) return 'json'
  return 'text'
}

function prettyXml(xml: string): string {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length) return xml
  const out: string[] = []
  const walk = (n: Node, depth: number) => {
    const pad = '  '.repeat(depth)
    if (n.nodeType === Node.TEXT_NODE) { const v = (n.nodeValue ?? '').trim(); if (v) out.push(pad + v); return }
    if (n.nodeType === Node.COMMENT_NODE) { out.push(`${pad}<!--${n.nodeValue}-->`); return }
    if (n.nodeType === Node.CDATA_SECTION_NODE) { out.push(`${pad}<![CDATA[${n.nodeValue}]]>`); return }
    if (n.nodeType !== Node.ELEMENT_NODE) return
    const el = n as Element
    const attrs = Array.from(el.attributes).map(a => ` ${a.name}="${a.value.replace(/"/g, '&quot;')}"`).join('')
    const kids = Array.from(el.childNodes).filter(k => k.nodeType !== Node.TEXT_NODE || (k.nodeValue ?? '').trim())
    if (kids.length === 0) { out.push(`${pad}<${el.tagName}${attrs}/>`); return }
    if (kids.length === 1 && kids[0].nodeType === Node.TEXT_NODE) { out.push(`${pad}<${el.tagName}${attrs}>${(kids[0].nodeValue ?? '').trim()}</${el.tagName}>`); return }
    out.push(`${pad}<${el.tagName}${attrs}>`)
    kids.forEach(k => walk(k, depth + 1))
    out.push(`${pad}</${el.tagName}>`)
  }
  Array.from(doc.childNodes).forEach(n => walk(n, 0))
  return out.join('\n')
}

/** Easier to read: one EDI / HL7 segment per line, indented XML and JSON. Returns the text unchanged when it cannot be read. */
export function formatContent(text: string, kind: ContentKind = detectKind(text)): string {
  try {
    switch (kind) {
      case 'x12': {
        const t = text.trimStart()
        const term = t.charAt(105)
        if (!term || /[A-Za-z0-9 ]/.test(term)) return text
        return t.split(term).map(s => s.replace(/^[\r\n]+/, '')).filter(s => s.length).map(s => s + term).join('\n')
      }
      case 'edifact': {
        const t = text.trimStart()
        const term = t.startsWith('UNA') ? t.charAt(8) : "'"
        const rel = t.startsWith('UNA') ? t.charAt(6) : '?'
        const segs: string[] = []; let cur = ''
        for (let i = 0; i < t.length; i++) {
          const ch = t[i]
          if (ch === rel && i + 1 < t.length) { cur += ch + t[++i]; continue }
          cur += ch
          if (ch === term) { segs.push(cur.replace(/^[\r\n]+/, '')); cur = '' }
        }
        if (cur.trim()) segs.push(cur)
        return segs.join('\n')
      }
      case 'hl7': return text.split(/\r\n|\r|\n/).filter(s => s.length).join('\n')
      case 'xml': return prettyXml(text)
      case 'json': return JSON.stringify(JSON.parse(text), null, 2)
      default: return text
    }
  } catch { return text }
}

const KIND_LABEL: Record<ContentKind, string> = { x12: 'X12', edifact: 'EDIFACT', hl7: 'HL7 v2', xml: 'XML', json: 'JSON', text: 'Text' }

export function download(text: string, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

/** A message part with Format, Wrap, Copy and Download, line numbers and highlighted search text. */
export function ContentView({ text, name, highlight, empty = '(empty)', fileName, asWritten }: { text?: string | null; name: string; highlight?: string; empty?: string; fileName?: string | null; asWritten?: boolean }) {
  // a written file is shown as it is on disk (Format off), so what you see is exactly the file
  const [formatted, setFormatted] = useState(!asWritten)
  const [wrap, setWrap] = useState(false)
  const kind = useMemo(() => detectKind(text ?? ''), [text])
  const shown = useMemo(() => (text ? (formatted ? formatContent(text, kind) : text) : ''), [text, formatted, kind])
  const lines = useMemo(() => shown.split('\n'), [shown])
  if (!text) return <div className="mb-empty">{empty}</div>
  const ext = kind === 'x12' || kind === 'edifact' ? 'edi' : kind === 'hl7' ? 'hl7' : kind === 'text' ? 'txt' : kind
  const hl = highlight?.trim()
  const mark = (line: string) => {
    if (!hl) return line
    const parts = line.split(new RegExp(`(${hl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'i'))
    return parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p))
  }
  return (
    <div className="mb-content">
      <div className="mb-content-bar">
        <span className="pill sm">{KIND_LABEL[kind]}</span>
        {fileName && <span className="small mono" data-testid="sent-file-name" title="The file this destination wrote">📄 {fileName}</span>}
        <span className="small muted">{text.length.toLocaleString()} characters · {lines.length.toLocaleString()} line(s)</span>
        <span style={{ flex: 1 }} />
        <label className="check small"><input type="checkbox" checked={formatted} onChange={e => setFormatted(e.target.checked)} /> Format</label>
        <label className="check small"><input type="checkbox" checked={wrap} onChange={e => setWrap(e.target.checked)} /> Wrap lines</label>
        <button className="sm" onClick={async () => { await navigator.clipboard.writeText(text); toast.success('Copied.') }}>Copy</button>
        <button className="sm" onClick={() => download(text, fileName || `${name}.${ext}`)}>{fileName ? 'Download file' : 'Download'}</button>
      </div>
      <div className={`mb-code ${wrap ? 'wrap' : ''}`} data-testid="mb-code">
        {lines.length > 5000
          ? <pre>{shown}</pre>
          : lines.map((l, i) => <div key={i} className="mb-line"><span className="mb-ln">{i + 1}</span><span className="mb-tx">{mark(l)}</span></div>)}
      </div>
    </div>
  )
}
