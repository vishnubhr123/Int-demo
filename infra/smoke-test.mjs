// Smoke test of a running NexBridge: health, readiness, sign-in, a channel that receives over HTTP and writes a file,
// one message through it, and clean-up. Exit code 0 = passed.
//   NB_URL=https://nexbridge.example.com NB_EMAIL=... NB_PASSWORD=... node infra/smoke-test.mjs
// Use a dedicated smoke-test account in a test tenant; the test creates and deletes its own channel.
const BASE = (process.env.NB_URL ?? 'http://localhost:5229').replace(/\/$/, '')
const email = process.env.NB_EMAIL, password = process.env.NB_PASSWORD
let failures = 0
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failures++ }
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function waitFor(url, seconds) {
  for (let i = 0; i < seconds; i++) { try { const r = await fetch(url); if (r.ok) return true } catch { } await sleep(1000) }
  return false
}
if (!email || !password) { console.log('Set NB_EMAIL and NB_PASSWORD.'); process.exit(2) }
check(await waitFor(`${BASE}/health`, 120), 'health answers')
check(await waitFor(`${BASE}/ready`, 30), 'ready for traffic')
let r = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) })
let body = await r.json().catch(() => ({}))
if (body.user?.mustChangePassword) {
  const t0 = body.token
  const next = password + 'x'
  await fetch(`${BASE}/api/auth/change-password`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t0}` }, body: JSON.stringify({ currentPassword: password, newPassword: next }) })
  r = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: next }) })
  body = await r.json().catch(() => ({}))
}
check(r.ok && !!body.token, `sign-in (${r.status})`)
if (!body.token) process.exit(1)
const token = body.token
const call = async (method, url, data) => {
  const res = await fetch(BASE + url, { method, headers: { Authorization: `Bearer ${token}`, ...(data ? { 'Content-Type': 'application/json' } : {}) }, body: data ? JSON.stringify(data) : undefined })
  const text = await res.text()
  return { status: res.status, body: text ? JSON.parse(text) : null }
}
const key = 'smoke-' + Math.random().toString(36).slice(2)
const ch = await call('POST', '/api/channels', { name: `Smoke test ${new Date().toISOString()}`, description: 'created and removed by infra/smoke-test.mjs', config: {
  source: { type: 'http', settings: { apiKey: key } },
  destinations: [{ name: 'file', type: 'file', settings: { directory: 'smoke-test', fileName: '{{messageId}}.txt' } }] } })
check(ch.status === 201, `channel created (${ch.status})`)
const id = ch.body?.id
try {
  const dep = await call('POST', `/api/channels/${id}/deploy`)
  check(dep.body?.state === 'DEPLOYED', `channel deployed (${dep.body?.state ?? dep.status})`)
  const sent = await fetch(`${BASE}/ingest/${id}`, { method: 'POST', headers: { 'X-Api-Key': key, 'Content-Type': 'text/plain' }, body: 'smoke test message' })
  check(sent.status >= 200 && sent.status < 300, `message accepted (${sent.status})`)
  let status = ''
  for (let i = 0; i < 30 && status !== 'SENT'; i++) {
    await sleep(1000)
    const l = await call('GET', `/api/messages?channelId=${id}`)
    status = l.body?.items?.[0]?.status ?? ''
  }
  check(status === 'SENT', `message delivered (${status || 'not seen'})`)
} finally {
  if (id) { await call('POST', `/api/channels/${id}/undeploy`); const d = await call('DELETE', `/api/channels/${id}`); check(d.status === 204, 'channel removed') }
}
console.log(failures ? `${failures} SMOKE CHECK(S) FAILED` : 'SMOKE TEST PASSED')
process.exit(failures ? 1 : 0)
