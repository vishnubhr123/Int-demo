// Soak and chaos run. Starts the independent counter, creates a channel (HTTP in -> HTTP out to the counter and a file copy),
// sends a load profile for the given time, runs chaos scenarios on a schedule, then waits for the queue to drain and writes
// results.json for report.mjs.
//
// Local (spawns its own servers from a built Engine.Api folder, against the local PostgreSQL):
//   node soak.mjs --api <Engine.Api build folder> --nodes 2 --minutes 10 --rate 20 --out results.json
// Against a running installation (chaos limited to the counter outage; use AWS FIS / kubectl for pod and database chaos):
//   NB_URL=... NB_EMAIL=... NB_PASSWORD=... node soak.mjs --minutes 10080 --rate 20 --counter-url http://<reachable counter>
import { spawn, execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { start as startCounter } from './counter.mjs'

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d }
const minutes = Number(arg('minutes', '10')), rate = Number(arg('rate', '20')), nodesN = Number(arg('nodes', '2'))
const apiDir = arg('api', ''), out = arg('out', 'results.json')
const counterPort = Number(arg('counter-port', '7070')), counterUrl = arg('counter-url', `http://localhost:${counterPort}`)
const pgContainer = arg('pg-container', 'local-postgres-1')
const run = crypto.randomBytes(3).toString('hex')
const sleep = ms => new Promise(r => setTimeout(r, ms))
const events = []
const ev = (kind, detail) => { events.push({ at: new Date().toISOString(), kind, detail }); console.log(`[${new Date().toISOString().slice(11, 19)}] ${kind}: ${detail}`) }

// ---- servers ----
const nodes = []
const dataRoot = path.join(os.tmpdir(), `nb-soak-${run}`)
function startNode(n) {
  const env = { ...process.env, ASPNETCORE_ENVIRONMENT: 'Development', Engine__NodeName: n.name, Engine__DataRoot: dataRoot, Engine__AllowPrivateNetworkTargets: 'true' }
  delete env.Db__AutoMigrate
  const log = fs.openSync(path.join(dataRoot, `${n.name}.log`), 'a')
  n.proc = spawn('dotnet', [path.join(apiDir, 'Engine.Api.dll'), '--urls', `http://localhost:${n.port}`], { cwd: apiDir, env, stdio: ['ignore', log, log] })
}
// like a load balancer: a server gets traffic once /ready says so (its channels are deployed)
async function healthy(url, seconds = 120) { for (let i = 0; i < seconds; i++) { try { if ((await fetch(url + '/ready')).ok) return true } catch { } await sleep(1000) } return false }
let BASE = process.env.NB_URL
if (apiDir) {
  fs.mkdirSync(dataRoot, { recursive: true })
  for (let i = 1; i <= nodesN; i++) { const n = { name: `soak-${i}`, port: 5260 + i }; nodes.push(n); startNode(n) }
  for (const n of nodes) if (!await healthy(`http://localhost:${n.port}`)) throw new Error(`${n.name} did not start; see ${dataRoot}`)
  BASE = `http://localhost:${nodes[0].port}`
  ev('servers', `${nodes.length} servers up, data in ${dataRoot}`)
}
if (!BASE) throw new Error('Give --api <build folder> or NB_URL.')

// ---- sign in ----
async function login(email, passwords) {
  for (const p of passwords) {
    const r = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: p }) })
    if (r.ok) return (await r.json()).token
  }
  throw new Error('sign-in failed')
}
const token = await login(process.env.NB_EMAIL ?? 'admin@acme.local', [process.env.NB_PASSWORD ?? 'E2e!Strong#Pass99', 'Acme!Strong#Pass1'])
const call = async (method, url, body, base = BASE) => {
  const r = await fetch(base + url, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null }
}

// ---- counter and channel ----
const counter = arg('counter-url') ? null : await startCounter(counterPort)
const key = 'soak-' + crypto.randomBytes(8).toString('hex')
const ch = await call('POST', '/api/channels', { name: `Soak ${run}`, description: 'tools/soak run', config: {
  source: { type: 'http', settings: { apiKey: key } },
  destinations: [
    { name: 'counter', type: 'http', settings: { url: `${counterUrl}/in`, method: 'POST', contentType: 'text/plain', timeoutSeconds: '10' } },
    { name: 'copy', type: 'file', settings: { directory: `soak-${run}`, fileName: '{{messageId}}.txt' } }],
  maxRetries: 100, retryBackoffSeconds: 2 } })
if (ch.status !== 201) throw new Error('channel: ' + JSON.stringify(ch.body))
const cid = ch.body.id
await call('POST', `/api/channels/${cid}/deploy`)
ev('channel', `${cid} deployed`)

// ---- load profile: 70 % small X12, 25 % HL7, 5 % 256 KB files ----
const big = 'X'.repeat(256 * 1024)
function payload(seq) {
  const tag = `SOAK-${run}-${seq}-${Date.now()}`
  const r = seq % 20
  if (r === 0) return `${tag}\n${big}`
  if (r < 6) return `MSH|^~\\&|SOAK|LAB|NB|NB|20260105||ADT^A01|${seq}|P|2.5\rPID|1||${tag}`
  return `ISA*00*          *00*          *ZZ*SOAK           *ZZ*NB             *260105*1200*U*00401*${String(seq % 999999999).padStart(9, '0')}*0*T*>~GS*IN*SOAK*NB*20260105*1200*1*X*004010~ST*810*0001~BIG*20260105*${tag}~SE*3*0001~GE*1*1~IEA*1*000000001~`
}
let seq = 0, accepted = 0, refused = 0, failedSend = 0
const targets = () => nodes.length ? nodes.filter(n => n.up !== false).map(n => `http://localhost:${n.port}`) : [BASE]
async function sendOne() {
  const s = ++seq
  const list = targets()
  for (let attempt = 0; attempt < 5; attempt++) {
    const base = list[(s + attempt) % list.length]
    try {
      const r = await fetch(`${base}/ingest/${cid}`, { method: 'POST', headers: { 'X-Api-Key': key, 'Content-Type': 'text/plain' }, body: payload(s) })
      if (r.status >= 200 && r.status < 300) { accepted++; return }
      if (r.status === 429 || r.status === 404 || r.status >= 500) { await sleep(500); continue }   // 404: that server's listener is not up (yet)
      refused++; return
    } catch { await sleep(500) }
  }
  failedSend++
}

// ---- chaos: crash a server, pause the database, take the counter down ----
const chaos = [
  { at: 0.25, name: 'counter outage 30 s', run: async () => fetch(`${counterUrl}/down?seconds=30`, { method: 'POST' }) },
  { at: 0.45, name: 'crash a server (kill, no drain), start it 20 s later', run: async () => {
    if (nodes.length < 2) return 'skipped: needs --api with 2 or more servers'
    const n = nodes[nodes.length - 1]; n.up = false; n.proc.kill('SIGKILL'); await sleep(20000); startNode(n); await healthy(`http://localhost:${n.port}`); n.up = true; return 'restarted'
  } },
  { at: 0.65, name: 'database paused 15 s', run: async () => {
    try { execFileSync('docker', ['pause', pgContainer]); await sleep(15000); execFileSync('docker', ['unpause', pgContainer]); return 'resumed' }
    catch (e) { return 'skipped: ' + e.message.split('\n')[0] }
  } },
]
const t0 = Date.now(), end = t0 + minutes * 60000
ev('load', `${rate}/s for ${minutes} min`)
const pending = new Set()
const windows = []
let nextChaos = 0
while (Date.now() < end) {
  const tick = Date.now()
  for (let i = 0; i < rate; i++) { const p = sendOne(); pending.add(p); p.finally(() => pending.delete(p)) }
  const frac = (Date.now() - t0) / (end - t0)
  if (nextChaos < chaos.length && frac >= chaos[nextChaos].at) {
    const c = chaos[nextChaos++]; ev('chaos', c.name)
    const w = { name: c.name, from: Date.now(), to: null }; windows.push(w)
    c.run().then(r => { w.to = Date.now(); ev('chaos done', `${c.name}: ${typeof r === 'string' ? r : 'ok'}`) }).catch(e => { w.to = Date.now(); ev('chaos failed', `${c.name}: ${e.message}`) })
  }
  await sleep(Math.max(0, 1000 - (Date.now() - tick)))
}
await Promise.all(pending)
ev('load done', `${seq} sent, ${accepted} accepted`)

// ---- drain: wait until the counter has every accepted message, or 10 minutes ----
let stats = null
for (let i = 0; i < 600; i++) {
  stats = await (await fetch(`${counterUrl}/stats`)).json()
  if (stats.unique >= accepted) break
  await sleep(1000)
}
const ms = await call('GET', `/api/messages?channelId=${cid}&status=ERROR`)
ev('drained', `${stats.unique} unique at the counter`)
// messages sent during a chaos window, or within the retry back-off after it (60 s), wait by design; the rest must be fast
const inChaos = t => windows.some(w => t >= w.from && t <= (w.to ?? Date.now()) + 60000)
const sorted = xs => xs.sort((a, b) => a - b)
const lat = sorted(stats.latencies.map(x => x[1]))
const calm = sorted(stats.latencies.filter(x => !inChaos(x[0])).map(x => x[1]))
const pctOf = (l, p) => l.length ? l[Math.min(l.length - 1, Math.floor(l.length * p))] : null
const pct = p => pctOf(lat, p)
fs.writeFileSync(out, JSON.stringify({
  run, startedAt: new Date(t0).toISOString(), minutes, rate, servers: nodes.length || 'external', sent: seq, accepted, refused, failedSend,
  delivered: stats.unique, duplicates: stats.duplicates, lost: Math.max(0, accepted - stats.unique), counterRefusedWhileDown: stats.refusedWhileDown,
  errorMessages: ms.body?.total ?? null, latencyMs: { p50: pct(0.5), p95: pct(0.95), p99: pct(0.99), max: lat.at(-1) ?? null },
  calmLatencyMs: { count: calm.length, p50: pctOf(calm, 0.5), p95: pctOf(calm, 0.95), p99: pctOf(calm, 0.99) }, chaosWindows: windows, events
}, null, 2))
ev('results', out)
await call('POST', `/api/channels/${cid}/undeploy`)
await call('DELETE', `/api/channels/${cid}`)
counter?.close()
for (const n of nodes) n.proc?.kill()
process.exit(0)
