import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { ColDef, ICellRendererParams } from 'ag-grid-community'
import { api } from '../api'
import { useAuth } from '../auth'
import { dateCol, linkCol, numCol, plainCol, textCol } from '../components/grid/columns'
import { LpGrid } from '../components/grid/LpGrid'
import { Icon } from '../components/Icon'
import { Tabs } from '../components/Tabs'
import { Tag, TONE } from '../components/Tag'
import { toast } from '../components/Toast'
import { ErrorText, Field, PageHead, useAsync } from '../ui'

interface Conn { channelId: string; channel: string; connector: string; role: string; type: string; target: string; ok: boolean; message: string; milliseconds: number; checkedAt: string; failuresInARow: number; downSince?: string }
interface Dest { channelId: string; channelName: string; destinationName: string; sent: number; failed: number; waiting: number; avgSeconds?: number; p95Seconds?: number; oldestWaitingMinutes?: number; lastError?: string; channelState?: string }
interface Point { minute: string; received: number; errors: number }
interface Health {
  window: number; checkEveryMinutes: number; engineOnThisNode: boolean
  summary: { connectionsOk: number; connectionsDown: number; sent: number; failed: number; waiting: number; waitingOnStoppedChannels: number; avgSeconds: number; perMinute: number }
  connections: Conn[]; destinations: Dest[]; throughput: Point[]
  node: string; sources: { channelId: string; channel: string; node: string }[]
}
interface AwsCheck { name: string; ok: boolean; detail: string; milliseconds: number }

const secs = (s?: number | null) => (s == null ? '' : s < 1 ? `${Math.round(s * 1000)} ms` : s < 120 ? `${s.toFixed(1)} s` : `${(s / 60).toFixed(1)} min`)

/** Messages per minute as bars, errors in red on top. */
function Throughput({ points, minutes }: { points: Point[]; minutes: number }) {
  const W = 600, H = 90
  const byMin = new Map(points.map(p => [new Date(p.minute.endsWith('Z') ? p.minute : p.minute + 'Z').getTime(), p]))
  const now = Math.floor(Date.now() / 60000) * 60000
  const slots = Array.from({ length: minutes }, (_, i) => byMin.get(now - (minutes - 1 - i) * 60000) ?? { minute: '', received: 0, errors: 0 })
  const max = Math.max(1, ...slots.map(s => s.received))
  const bw = W / slots.length
  const total = slots.reduce((a, s) => a + s.received, 0)
  if (total === 0) return <div className="spark-empty" role="img" aria-label="No messages in this period">No messages in the last {minutes >= 120 ? `${Math.round(minutes / 60)} hours` : `${minutes} minutes`}. Bars appear here as messages arrive.</div>
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Messages per minute, highest ${max}`}>
      {slots.map((s, i) => {
        const h = (s.received / max) * (H - 4), eh = (s.errors / max) * (H - 4)
        return <g key={i}><rect x={i * bw} y={H - h} width={Math.max(1, bw - 1)} height={h} className="bar" /><rect x={i * bw} y={H - eh} width={Math.max(1, bw - 1)} height={eh} className="bar-err" /></g>
      })}
    </svg>
  )
}

function Aws() {
  const [region, setRegion] = useState('us-east-1')
  const [bucket, setBucket] = useState('')
  const [res, setRes] = useState<AwsCheck[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function run() {
    setBusy(true); setError(null); setRes(null)
    try { setRes((await api<{ checks: AwsCheck[] }>('/api/diagnostics/aws', { body: { region, bucket } })).checks) } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="card stack" style={{ marginTop: 12 }}>
      <p className="muted">Checks what this server can reach in AWS with the credentials it runs under (environment keys, the EKS service account or the instance role). Nothing is written.</p>
      <div className="grid2">
        <Field label="Region"><input value={region} onChange={e => setRegion(e.target.value)} /></Field>
        <Field label="S3 bucket to try (optional)"><input value={bucket} onChange={e => setBucket(e.target.value)} placeholder="my-archive-bucket" /></Field>
      </div>
      <div><button className="primary" onClick={run} disabled={busy}>{busy ? 'Checking…' : 'Check AWS access'}</button></div>
      <ErrorText error={error} />
      {res && <ul className="checklist">{res.map(c => <li key={c.name} className={c.ok ? 'ok' : 'bad'}><strong>{c.ok ? '✓' : '✕'} {c.name}</strong> <span>{c.detail}</span> <span className="muted small">{c.milliseconds} ms</span></li>)}</ul>}
    </div>
  )
}

export function HealthPage() {
  const nav = useNavigate()
  const { can } = useAuth()
  const [minutes, setMinutes] = useState(60)
  const { data, error, loading, reload } = useAsync(() => api<Health>(`/api/health?minutes=${minutes}`), [minutes], 15000)
  const [tab, setTab] = useState('connections')
  const [checking, setChecking] = useState(false)
  const connCols = useMemo<ColDef<Conn>[]>(() => [
    { colId: 'ok', headerName: 'Status', field: 'ok', width: 130, filter: false, cellRenderer: (p: ICellRendererParams<Conn>) => p.data ? <Tag label={p.data.ok ? 'Reachable' : 'Down'} color={p.data.ok ? TONE.success : TONE.danger} /> : null },
    linkCol<Conn>({ colId: 'channel', headerName: 'Channel', field: 'channel', onOpen: r => nav(`/channels/${r.channelId}`), sub: r => `${r.connector} (${r.role})` }),
    textCol<Conn>({ colId: 'target', headerName: 'Connects to', field: 'target', valueGetter: p => p.data ? `${p.data.type.toUpperCase()} ${p.data.target}` : '' }),
    textCol<Conn>({ colId: 'message', headerName: 'Result', field: 'message', flex: 2, cellClass: p => (p.data?.ok ? '' : 'bad-text') }),
    numCol<Conn>({ colId: 'ms', headerName: 'Time (ms)', field: 'milliseconds' }),
    numCol<Conn>({ colId: 'fails', headerName: 'Failed in a row', field: 'failuresInARow', width: 140 }),
    dateCol<Conn>({ colId: 'checkedAt', headerName: 'Checked', field: 'checkedAt' }),
  ], [nav])
  const destCols = useMemo<ColDef<Dest>[]>(() => [
    linkCol<Dest>({ colId: 'dest', headerName: 'Destination', field: 'destinationName', onOpen: r => nav(`/channels/${r.channelId}`), sub: r => r.channelState && r.channelState !== 'DEPLOYED' ? <span>{r.channelName} · <span className="bad-text">channel {r.channelState === 'FAILED' ? 'failed to start' : 'stopped'}</span></span> : r.channelName }),
    numCol<Dest>({ colId: 'sent', headerName: 'Delivered', field: 'sent' }),
    numCol<Dest>({ colId: 'failed', headerName: 'Failed', field: 'failed', cellStyle: p => (p.value > 0 ? { color: '#b42318', fontWeight: 700 } : undefined) }),
    numCol<Dest>({ colId: 'waiting', headerName: 'Waiting', field: 'waiting', cellStyle: p => (p.value > 0 ? { color: '#b54708', fontWeight: 700 } : undefined) }),
    numCol<Dest>({ colId: 'avg', headerName: 'Average time', field: 'avgSeconds', width: 130, valueFormatter: p => secs(p.value), filter: false }),
    numCol<Dest>({ colId: 'p95', headerName: '95% within', field: 'p95Seconds', width: 130, valueFormatter: p => secs(p.value), filter: false }),
    numCol<Dest>({ colId: 'oldest', headerName: 'Oldest waiting', field: 'oldestWaitingMinutes', width: 140, valueFormatter: p => (p.value == null ? '' : secs(p.value * 60)), filter: false }),
    plainCol<Dest>({ colId: 'err', headerName: 'Last error', valueGetter: p => (p.data?.lastError ?? '').split('\n')[0], tooltipValueGetter: p => p.data?.lastError ?? '', flex: 2, cellClass: 'bad-text' }),
  ], [nav])

  async function checkNow() {
    setChecking(true)
    try { await api('/api/health/check-now', { method: 'POST', body: {} }); reload(); toast.success('All connections were checked.') }
    catch (e) { toast.error((e as Error).message) } finally { setChecking(false) }
  }

  const s = data?.summary
  const cards: [string, string | number, string][] = s ? [
    ['Connections reachable', s.connectionsOk, 'ok'], ['Connections down', s.connectionsDown, s.connectionsDown ? 'bad' : ''],
    [`Delivered (${minutes} min)`, s.sent, 'ok'], ['Failed', s.failed, s.failed ? 'bad' : ''], ['Waiting now', s.waiting, s.waiting ? 'warn' : ''],
    ['Average delivery time', secs(s.avgSeconds) || '-', ''], ['Messages per minute', s.perMinute, ''],
    ...(s.waitingOnStoppedChannels > 0 ? [['Waiting on stopped channels', s.waitingOnStoppedChannels, 'warn'] as [string, number, string]] : []),
  ] : []
  return (
    <>
      <PageHead title="Health">
        <select value={minutes} onChange={e => setMinutes(Number(e.target.value))} aria-label="Time window" style={{ width: 'auto' }}>
          <option value={15}>Last 15 minutes</option><option value={60}>Last hour</option><option value={360}>Last 6 hours</option><option value={1440}>Last 24 hours</option>
        </select>
        {can('Editor') && <button className="primary" onClick={checkNow} disabled={checking}><Icon name="refresh" size={16} /> {checking ? 'Checking…' : 'Check connections now'}</button>}
      </PageHead>
      <ErrorText error={error} />
      {data && (
        <>
          <div className="cards">{cards.map(([l, n, cls]) => <div key={l} className={`stat ${cls}`}><div className="n">{n}</div><div className="l">{l}</div></div>)}</div>
          <div className="card spark-card">
            <div className="row between"><strong>Messages per minute</strong><span className="small muted"><span className="dot ok" /> received <span className="dot bad" /> failed</span></div>
            <Throughput points={data.throughput} minutes={Math.min(minutes, 240)} />
            <span className="small muted">Every switched-on connection is tested every {data.checkEveryMinutes} minutes{data.engineOnThisNode ? '' : ' on the engine nodes'}. Add an alert of type “A system cannot be reached” to be told in Teams or by e-mail.</span>
          </div>
        </>
      )}
      <Tabs active={tab} onChange={setTab}
        tabs={[{ key: 'connections', label: 'Connections', count: data?.connections.length ?? 0 }, { key: 'performance', label: 'Delivery performance', count: data?.destinations.length ?? 0 },
          { key: 'servers', label: 'Servers', count: new Set(data?.sources.map(s => s.node) ?? []).size || null },
          ...(can('Admin') ? [{ key: 'aws', label: 'AWS access' }] : [])]} />
      {tab === 'connections' && <LpGrid<Conn> columns={connCols} rows={data?.connections ?? []} rowId={r => r.channelId + r.connector} loading={loading} storageKey="health-conn" onRefresh={reload}
        empty={{ title: 'No connections checked yet', text: 'Switched-on channels with SFTP, FTP, HTTP, database, MLLP, Kafka, S3, e-mail or DICOM connectors appear here after the first check.' }} />}
      {tab === 'performance' && <LpGrid<Dest> columns={destCols} rows={data?.destinations ?? []} rowId={r => r.channelId + r.destinationName} loading={loading} storageKey="health-dest" onRefresh={reload}
        empty={{ title: 'Nothing delivered in this window', text: 'Delivery times and backlog per destination appear here.' }} />}
      {tab === 'servers' && data && (
        <div className="card stack" style={{ marginTop: 12 }} data-testid="servers">
          <p className="muted">Every server sends deliveries and answers HTTP, MLLP and DICOM. A source that polls (folders, SFTP, FTP, databases, APIs, S3, scripts) is read by one server at a time. If that server stops, another takes over within about 40 seconds. This page was served by <code>{data.node}</code>.</p>
          {data.sources.length === 0 ? <p className="muted">No polling source is running.</p> : (
            <table className="plain-table"><thead><tr><th>Channel</th><th>Read by</th></tr></thead>
              <tbody>{data.sources.map(s => <tr key={s.channelId}><td><a href={`/channels/${s.channelId}`} onClick={e => { e.preventDefault(); nav(`/channels/${s.channelId}`) }}>{s.channel}</a></td><td><code>{s.node}</code></td></tr>)}</tbody></table>
          )}
        </div>
      )}
      {tab === 'aws' && <Aws />}
    </>
  )
}
