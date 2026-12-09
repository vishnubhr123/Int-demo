// Rolling restart under load: three servers on one database and one data folder, files dropped continuously into a
// file channel, and each server drained (graceful stop, like SIGTERM) and started again in turn. Every file must be
// processed and delivered exactly once.
// Usage: node rolling.mjs <path to the built Engine.Api folder> <dataRoot> [files=600]
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

const [apiDir, dataRoot, nArg] = process.argv.slice(2)
const N = Number(nArg ?? 600)
const SECRET = 'rolling-test-secret-' + crypto.randomBytes(16).toString('hex')
const nodes = [1, 2, 3].map(i => ({ name: `roll-${i}`, port: 5240 + i, internal: 8090 + i, proc: null }))
const sleep = ms => new Promise(r => setTimeout(r, ms))
fs.mkdirSync(dataRoot, { recursive: true })

function start(n) {
  const env = { ...process.env, ASPNETCORE_ENVIRONMENT: 'Development', Engine__NodeName: n.name, Engine__DataRoot: dataRoot,
    Cluster__InternalPort: String(n.internal), Cluster__InternalUrl: `http://localhost:${n.internal}`, Cluster__Secret: SECRET, Cluster__DrainSeconds: '30' }
  delete env.Db__AutoMigrate
  const log = fs.openSync(path.join(dataRoot, `${n.name}.log`), 'a')
  n.proc = spawn('dotnet', [path.join(apiDir, 'Engine.Api.dll'), '--urls', `http://localhost:${n.port}`], { cwd: apiDir, env, stdio: ['ignore', log, log] })
  n.exited = new Promise(r => n.proc.on('exit', r))
}
async function up(n, path = '/health') {
  for (let i = 0; i < 120; i++) { try { const r = await fetch(`http://localhost:${n.port}${path}`); if (r.ok) return } catch { } await sleep(500) }
  throw new Error(`${n.name} did not start`)
}
function signed(n, p) {
  const body = '{}', t = Math.floor(Date.now() / 1000)
  const hash = crypto.createHash('sha256').update(body).digest('hex').toUpperCase()
  const sig = crypto.createHmac('sha256', SECRET).update(`POST\n${p}\n${t}\n${hash}`).digest('hex').toUpperCase()
  return fetch(`http://localhost:${n.internal}${p}`, { method: 'POST', body, headers: { 'Content-Type': 'application/json', 'X-NB-Node': 'rolling-test', 'X-NB-Time': String(t), 'X-NB-Signature': sig } })
}

for (const n of nodes) { start(n); await up(n) }
const A = `http://localhost:${nodes[0].port}`
let token
for (const p of ['E2e!Strong#Pass99', 'Acme!Strong#Pass1']) {
  const r = await fetch(`${A}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@acme.local', password: p }) })
  if (r.ok) { token = (await r.json()).token; break }
}
const h = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
const call = async (base, m, u, b) => { const r = await fetch(base + u, { method: m, headers: h, body: b ? JSON.stringify(b) : undefined }); const t = await r.text(); if (!r.ok) throw new Error(`${u} ${r.status} ${t}`); return t ? JSON.parse(t) : null }
const live = () => nodes.find(n => n.proc && n.proc.exitCode === null && !n.draining)
const any = () => `http://localhost:${live().port}`
const me = await call(A, 'GET', '/api/auth/me')
const stamp = Date.now()
const ch = await call(A, 'POST', '/api/channels', { name: 'Rolling restart ' + stamp, description: 'three servers', config: {
  source: { type: 'file', settings: { directory: `rolling-${stamp}/in`, pattern: '*.edi', pollSeconds: '1', parallelism: '4', afterRead: 'move' } },
  destinations: [{ name: 'out', type: 'file', settings: { directory: `rolling-${stamp}/out`, fileName: '{{source.filename}}' } }] } })
await call(A, 'POST', `/api/channels/${ch.id}/deploy`)
for (const n of nodes) for (let i = 0; i < 60; i++) { const c = await call(`http://localhost:${n.port}`, 'GET', `/api/channels/${ch.id}`); if (c.state?.state === 'DEPLOYED') break; await sleep(500) }
const tenantDir = path.join(dataRoot, me.tenantId.replace(/-/g, ''), `rolling-${stamp}`)
const inDir = path.join(tenantDir, 'in'), outDir = path.join(tenantDir, 'out')
fs.mkdirSync(inDir, { recursive: true })
const body = i => `ISA*00*          *00*          *ZZ*BUYER          *ZZ*SUPPLIER       *260105*0930*U*00401*${String(i).padStart(9, '0')}*0*P*>~GS*PO*BUYER*SUPPLIER*20260105*0930*${i}*X*004010~ST*850*0001~BEG*00*SA*ROLL-${i}**20260105~PO1*1*6*CA*12.50**VN*A100~CTT*1~SE*5*0001~GE*1*${i}~IEA*1*${String(i).padStart(9, '0')}~`
// files arrive all through the restarts: about 10 per second
const t0 = Date.now()
const writer = (async () => {
  for (let i = 1; i <= N; i++) {
    const f = path.join(inDir, `R-${String(i).padStart(5, '0')}.edi`)
    fs.writeFileSync(f + '.tmp', body(i)); fs.renameSync(f + '.tmp', f)
    await sleep(100)
  }
})()
const events = []
await sleep(5000)
for (const n of nodes) {
  n.draining = true
  const r = await signed(n, '/internal/drain')
  const ready = await fetch(`http://localhost:${n.port}/ready`).then(x => x.status).catch(() => 'down')
  const t = Date.now()
  await n.exited
  events.push({ node: n.name, drainAnswer: r.status, readyWhileDraining: ready, stoppedAfterSeconds: (Date.now() - t) / 1000 })
  start(n); await up(n, '/ready'); n.draining = false
  await sleep(4000)
}
await writer
let counts = null
while (Date.now() - t0 < 300000) {
  counts = await call(any(), 'GET', `/api/messages/counts?channelId=${ch.id}`)
  const total = Object.values(counts.byStatus ?? {}).reduce((a, b) => a + b, 0)
  if ((counts.byStatus?.SENT ?? 0) >= N || total > N) break
  await sleep(1000)
}
const total = Object.values(counts.byStatus ?? {}).reduce((a, b) => a + b, 0)
const outFiles = fs.existsSync(outDir) ? fs.readdirSync(outDir).filter(f => f.endsWith('.edi')).length : 0
const left = fs.readdirSync(inDir).filter(f => f.endsWith('.edi')).length
const result = { files: N, messages: total, byStatus: counts.byStatus, outputFiles: outFiles, leftInInbox: left, seconds: (Date.now() - t0) / 1000, restarts: events }
console.log(JSON.stringify(result, null, 2))
await call(any(), 'POST', `/api/channels/${ch.id}/undeploy`)
for (const n of nodes) { if (n.proc.exitCode === null) { await signed(n, '/internal/drain'); await n.exited } }
const ok = total === N && outFiles === N && left === 0 && (counts.byStatus?.SENT ?? 0) === N && events.every(e => e.drainAnswer === 202 && e.readyWhileDraining === 503)
console.log(ok ? 'ROLLING OK: every file delivered exactly once through three restarts' : 'ROLLING PROBLEM')
process.exit(ok ? 0 : 1)
