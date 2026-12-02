// Simple load test: sends N messages to an HTTP channel and measures how long until all are delivered.
// Usage: node load.mjs [count] [concurrency]   (API must be running)
const BASE = process.env.BASE_URL ?? 'http://localhost:5229'
const N = Number(process.argv[2] ?? 1000), C = Number(process.argv[3] ?? 20)
const pw = ['Acme!Strong#Pass1', 'E2e!Strong#Pass99', 'ChangeMe!12345']
let token
for (const p of pw) {
  const r = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@acme.local', password: p }) })
  if (r.ok) { token = (await r.json()).token; break }
}
if (!token) throw new Error('login failed')
const h = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
const call = async (m, u, b) => { const r = await fetch(BASE + u, { method: m, headers: h, body: b ? JSON.stringify(b) : undefined }); const t = await r.text(); if (!r.ok) throw new Error(`${u} ${r.status} ${t}`); return t ? JSON.parse(t) : null }
const key = 'load-' + Date.now()
const ch = await call('POST', '/api/channels', { name: 'Load test ' + Date.now(), description: 'load', config: {
  source: { type: 'http', settings: { apiKey: key } },
  destinations: [{ name: 'out', type: 'file', settings: { directory: 'load-out', fileName: '{{messageId}}.txt' } }] } })
await call('POST', `/api/channels/${ch.id}/deploy`)
const started = Date.now()
let sent = 0, failed = 0, next = 0
await Promise.all(Array.from({ length: C }, async () => {
  while (true) {
    const i = next++; if (i >= N) break
    const r = await fetch(`${BASE}/ingest/${ch.id}`, { method: 'POST', headers: { 'X-Api-Key': key }, body: `message ${i} `.padEnd(500, 'x') })
    r.ok ? sent++ : failed++
  }
}))
const accepted = Date.now()
let done = 0
while (Date.now() - started < 300000) {
  const c = await call('GET', `/api/messages/counts?channelId=${ch.id}`)
  done = (c.byStatus?.SENT ?? 0)
  if (done >= sent) break
  await new Promise(r => setTimeout(r, 500))
}
const secs = (Date.now() - started) / 1000
console.log(JSON.stringify({ messages: N, accepted: sent, rejected: failed, delivered: done, acceptSeconds: (accepted - started) / 1000, totalSeconds: secs, deliveredPerSecond: +(done / secs).toFixed(1) }, null, 2))
await call('POST', `/api/channels/${ch.id}/undeploy`)
process.exit(done >= sent && failed === 0 ? 0 : 1)
