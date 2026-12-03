// Two-node test: one file channel, N files dropped into a shared folder, every file must be processed exactly once.
// Usage: node cluster.mjs <dataRoot> <files> [killAfter]   (nodes on :5229 and :5230, same database and data folder)
// When killAfter is given the script prints KILL_NOW after that many messages; the caller stops the node that reads the source.
import fs from 'node:fs'
import path from 'node:path'
const [dataRoot, nArg, killArg] = process.argv.slice(2)
const N = Number(nArg ?? 1000), KILL = killArg ? Number(killArg) : null
const A = 'http://localhost:5229', B = 'http://localhost:5230'
let token
for (const p of ['E2e!Strong#Pass99', 'Acme!Strong#Pass1']) {
  const r = await fetch(`${A}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@acme.local', password: p }) })
  if (r.ok) { token = (await r.json()).token; break }
}
const h = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
const call = async (base, m, u, b) => { const r = await fetch(base + u, { method: m, headers: h, body: b ? JSON.stringify(b) : undefined }); const t = await r.text(); if (!r.ok) throw new Error(`${u} ${r.status} ${t}`); return t ? JSON.parse(t) : null }
const me = await call(A, 'GET', '/api/auth/me')
const stamp = Date.now()
const ch = await call(A, 'POST', '/api/channels', { name: 'Cluster test ' + stamp, description: 'two nodes', config: {
  source: { type: 'file', settings: { directory: `cluster-${stamp}/in`, pattern: '*.edi', pollSeconds: '1', parallelism: '8', afterRead: 'move' } },
  destinations: [{ name: 'out', type: 'file', settings: { directory: `cluster-${stamp}/out`, fileName: '{{source.filename}}' } }] } })
await call(A, 'POST', `/api/channels/${ch.id}/deploy`)
// wait until the second node runs the channel too (its reconciler checks every 10 seconds)
for (let i = 0; i < 40; i++) {
  const c = await call(B, 'GET', `/api/channels/${ch.id}`)
  if (c.state?.state === 'DEPLOYED') break
  await new Promise(r => setTimeout(r, 500))
}
const owner = async () => ((await call(B, 'GET', '/api/health?minutes=15')).sources.find(s => s.channelId === ch.id) ?? {}).node
console.log('SOURCE_NODE', await owner())
const inDir = path.join(dataRoot, me.tenantId.replace(/-/g, ''), `cluster-${stamp}`, 'in')
const outDir = path.join(dataRoot, me.tenantId.replace(/-/g, ''), `cluster-${stamp}`, 'out')
fs.mkdirSync(inDir, { recursive: true })
const body = i => `ISA*00*          *00*          *ZZ*BUYER          *ZZ*SUPPLIER       *260105*0930*U*00401*${String(i).padStart(9, '0')}*0*P*>~GS*PO*BUYER*SUPPLIER*20260105*0930*${i}*X*004010~ST*850*0001~BEG*00*SA*PO-${i}**20260105~` + 'PO1*1*6*CA*12.50**VN*A100~'.repeat(60) + `CTT*60~SE*64*0001~GE*1*${i}~IEA*1*${String(i).padStart(9, '0')}~`
const t0 = Date.now()
// write as .tmp and rename, the way a partner's SFTP upload completes
for (let i = 1; i <= N; i++) { const f = path.join(inDir, `PO-${String(i).padStart(5, '0')}.edi`); fs.writeFileSync(f + '.tmp', body(i)); fs.renameSync(f + '.tmp', f) }
const written = (Date.now() - t0) / 1000
let killed = false, last = 0
while (Date.now() - t0 < 600000) {
  const c = await call(B, 'GET', `/api/messages/counts?channelId=${ch.id}`)
  const total = Object.values(c.byStatus ?? {}).reduce((a, b) => a + b, 0), sent = c.byStatus?.SENT ?? 0
  if (KILL && !killed && total >= KILL) { console.log('KILL_NOW', await owner()); killed = true }
  if (sent >= N || (total > N)) { last = total; break }
  await new Promise(r => setTimeout(r, 500))
  last = total
}
const secs = (Date.now() - t0) / 1000
const outFiles = fs.existsSync(outDir) ? fs.readdirSync(outDir).filter(f => f.endsWith('.edi')).length : 0
const left = fs.readdirSync(inDir).filter(f => f.endsWith('.edi')).length
const c = await call(B, 'GET', `/api/messages/counts?channelId=${ch.id}`)
const result = { files: N, messages: Object.values(c.byStatus ?? {}).reduce((a, b) => a + b, 0), byStatus: c.byStatus, outputFiles: outFiles, leftInInbox: left,
  writeSeconds: written, totalSeconds: secs, filesPerMinute: Math.round(N / secs * 60), sourceNodeAtEnd: await owner() }
console.log(JSON.stringify(result, null, 2))
await call(B, 'POST', `/api/channels/${ch.id}/undeploy`)
const ok = result.messages === N && outFiles === N && left === 0
console.log(ok ? 'CLUSTER OK: every file processed exactly once' : 'CLUSTER PROBLEM')
process.exit(ok ? 0 : 1)
