// Browser check of the Message browser and the Send message dialog. Start the API first: http://localhost:5229
// Creates its own test channel (HTTP source -> file destination), sends an X12 message by hand and reads every view.
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import path from 'node:path'
const BASE = process.env.BASE_URL ?? 'http://localhost:5229'
const EDGE = [process.env.EDGE_PATH, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe', '/usr/bin/microsoft-edge'].find(p => p && fs.existsSync(p))
const SHOTS = path.resolve('..', '..', 'e2e-shots')
fs.mkdirSync(SHOTS, { recursive: true })
let failures = 0
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failures++ }
const sleep = ms => new Promise(r => setTimeout(r, ms))

async function login(email, passwords) {
  for (const p of passwords) {
    const r = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: p }) })
    if (r.ok) return (await r.json()).token
  }
  throw new Error('login failed for ' + email)
}
const token = await login('admin@acme.local', ['E2e!Strong#Pass99', 'Acme!Strong#Pass1'])
const call = async (method, url, body) => {
  const r = await fetch(BASE + url, { method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const t = await r.text()
  return { status: r.status, body: t ? JSON.parse(t) : null }
}

const name = `E2E browser ${Date.now()}`
const created = await call('POST', '/api/channels', { name, description: 'TEST: message browser check', config: {
  source: { type: 'http', settings: { apiKey: 'e2e-browser-key' } },
  transformer: { enabled: true, language: 'javascript', code: "channelMap.put('po', 'PO-E2E-1'); return msg.replace('INV-E2E-1', 'INV-E2E-1-T');" },
  destinations: [{ name: 'Keep copy', type: 'file', settings: { directory: 'e2e-browser-out', fileName: '{{messageId}}.edi' } }] } })
check(created.status === 201 || created.status === 200, `test channel created (${created.status})`)
const cid = created.body.id
await call('PUT', `/api/channels/${cid}/organize`, { group: 'Mirth test', tags: ['test-only', 'e2e'] })
const dep = await call('POST', `/api/channels/${cid}/deploy`)
check(dep.body?.state === 'DEPLOYED', `test channel deployed (${dep.body?.state} ${dep.body?.error ?? ''})`)
const X12 = 'ISA*00*          *00*          *ZZ*E2ESENDER      *ZZ*E2ERECEIVER    *261207*1200*U*00401*000000001*0*T*>~GS*IN*S*R*20261207*1200*1*X*004010~ST*810*0001~BIG*20261207*INV-E2E-1**PO-E2E-1~SE*3*0001~GE*1*1~IEA*1*000000001~'

const browser = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ['--no-sandbox'], defaultViewport: { width: 1500, height: 1000 } })
try {
  const page = await browser.newPage()
  page.on('pageerror', e => { console.log('PAGE ERROR', e.message); failures++ })
  await page.goto(BASE + '/login-bootstrap', { waitUntil: 'domcontentloaded' })
  await page.evaluate(t => localStorage.setItem('nb.token', t), token)

  // 1) Send message dialog: paste, a source map value, send twice
  await page.goto(`${BASE}/message-browser?channelId=${cid}`, { waitUntil: 'networkidle0' })
  await page.waitForSelector('[data-testid="mb-filters"]')
  check(await page.$eval('select[aria-label="When"]', s => s.value) === 'today', 'browser opens on today')
  await page.click('[data-testid="mb-send"]')
  await page.waitForSelector('[data-testid="send-message"] textarea')
  await page.$eval('[data-testid="send-message"] textarea', (el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }, X12)
  await page.evaluate(() => { document.querySelector('[data-testid="send-message"] details').open = true })
  await page.evaluate(() => [...document.querySelectorAll('[data-testid="send-message"] button')].find(b => b.textContent === 'Add value').click())
  await page.type('input[aria-label="Source map name"]', 'originalFilename')
  await page.type('input[aria-label="Source map value"]', 'e2e-invoice.edi')
  await page.$eval('input[aria-label="Times"]', el => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, '2'); el.dispatchEvent(new Event('input', { bubbles: true })) })
  await page.screenshot({ path: path.join(SHOTS, 'mb-send-dialog.png') })
  await page.evaluate(() => [...document.querySelectorAll('[data-testid="send-message"] button')].find(b => b.textContent === 'Process message').click())
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="send-results"] tbody tr').length === 2, { timeout: 15000 })
  const results = await page.$$eval('[data-testid="send-results"] tbody tr', rs => rs.map(r => r.textContent))
  check(results.every(r => /RECEIVED|QUEUED|SENT|PROCESSED/i.test(r)), `two messages sent by hand (${results.join(' | ')})`)
  await page.evaluate(() => [...document.querySelectorAll('[data-testid="send-results"] button')].find(b => b.textContent === 'View message').click())
  await sleep(2500)

  // 2) list: source row and destination row per message
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="mb-list"] tr.mb-src').length >= 2, { timeout: 15000 })
  const srcRows = await page.$$eval('[data-testid="mb-list"] tr.mb-src', r => r.length)
  const dstRows = await page.$$eval('[data-testid="mb-list"] tr.mb-dst', r => r.map(x => x.textContent))
  check(srcRows === 2, `list shows 2 messages (${srcRows})`)
  check(dstRows.length === 2 && dstRows.every(t => t.includes('Keep copy')), 'each message shows its destination row')

  // 3) source tabs: raw (formatted one segment per line), transformed, maps
  await page.waitForSelector('[data-testid="mb-detail"] [data-testid="mb-code"]')
  const rawLines = await page.$$eval('[data-testid="mb-detail"] .mb-line', l => l.length)
  check(rawLines === 7, `raw X12 shown one segment per line (${rawLines} lines)`)
  const tab = async label => { await page.evaluate(l => [...document.querySelectorAll('.mb-tabs button')].find(b => b.textContent.startsWith(l)).click(), label); await sleep(300) }
  await tab('Transformed')
  check((await page.$eval('[data-testid="mb-detail"]', d => d.textContent)).includes('INV-E2E-1-T'), 'transformed tab shows the changed message')
  await tab('Maps')
  const srcMap = await page.$eval('[data-testid="mb-detail"]', d => d.textContent)
  check(srcMap.includes('originalFilename') && srcMap.includes('e2e-invoice.edi') && srcMap.includes('manual'), 'maps tab shows the source map values given by hand')

  // 4) destination: sent content, channel map, dates
  await page.evaluate(() => document.querySelector('[data-testid="mb-list"] tr.mb-dst').click())
  await sleep(1200)
  const tabs = await page.$$eval('.mb-tabs button', b => b.map(x => x.textContent))
  check(tabs.join(',').startsWith('Sent,Response,Maps'), `destination tabs: ${tabs.join(', ')}`)
  check((await page.$eval('[data-testid="mb-detail"]', d => d.textContent)).includes('INV-E2E-1-T'), 'sent tab shows what the destination wrote')
  await page.screenshot({ path: path.join(SHOTS, 'mb-destination.png') })
  await tab('Maps')
  check((await page.$eval('[data-testid="mb-detail"]', d => d.textContent)).includes('PO-E2E-1'), 'destination maps tab shows the channel map')

  // 5) search highlights the text; a status that matches nothing empties the list
  await page.type('input[aria-label="Text search"]', 'INV-E2E-1')
  await page.evaluate(() => [...document.querySelectorAll('[data-testid="mb-filters"] button')].find(b => b.textContent === 'Search').click())
  await sleep(1500)
  await page.evaluate(() => document.querySelector('[data-testid="mb-list"] tr.mb-src').click())
  await sleep(1200)
  await tab('Raw')
  check(await page.$('[data-testid="mb-detail"] mark') !== null, 'search text is highlighted in the content')
  await page.screenshot({ path: path.join(SHOTS, 'mb-source.png') })
  await page.evaluate(() => [...document.querySelectorAll('.mb-statuses label')].find(l => l.textContent.trim() === 'rejected').querySelector('input').click())
  await sleep(1500)
  check((await page.$$('[data-testid="mb-list"] tr.mb-src')).length === 0, 'status filter "rejected" shows no messages')

  // 6) the Messages page links here and the Dashboard opens the same dialog
  await page.goto(`${BASE}/messages?channelId=${cid}`, { waitUntil: 'networkidle0' })
  check(await page.evaluate(() => [...document.querySelectorAll('button')].some(b => b.textContent === 'Browser view')), 'Messages page has the Browser view button')

  // 7) the channel editor sends your own message (not only generated test messages)
  await page.goto(`${BASE}/channels/${cid}`, { waitUntil: 'networkidle0' })
  await page.waitForSelector('[data-testid="editor-send"]', { timeout: 10000 })
  await page.click('[data-testid="editor-send"]')
  await page.waitForSelector('[data-testid="send-message"] textarea')
  await page.$eval('[data-testid="send-message"] textarea', (el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }, X12.replace('INV-E2E-1', 'INV-OWN-7'))
  await page.evaluate(() => [...document.querySelectorAll('[data-testid="send-message"] button')].find(b => b.textContent === 'Process message').click())
  await page.waitForSelector('[data-testid="send-results"] tbody tr', { timeout: 15000 })
  await page.screenshot({ path: path.join(SHOTS, 'editor-send.png') })
  const own = await call('GET', `/api/messages?channelId=${cid}&q=INV-OWN-7`)
  check(own.body?.total === 1, `channel editor "Send message" processed the pasted message (${own.body?.total})`)

  // 8) AS2 receipts page lists messages and receipts
  await page.goto(`${BASE}/as2-receipts`, { waitUntil: 'networkidle0' })
  await page.waitForSelector('[data-testid="as2-receipts"]')
  const rcpt = await page.$$eval('[data-testid="as2-receipts"] tbody tr', r => r.map(x => x.textContent))
  check(rcpt.length > 0, `AS2 receipts page shows ${rcpt.length} row(s)`)
  await page.screenshot({ path: path.join(SHOTS, 'as2-receipts.png') })

  // 9) 997 / 999 tracking: a sent X12 group waits, then the partner's 997 marks it accepted
  const ctl = String(Date.now() % 100000000)
  const isa = (a, b) => `ISA*00*          *00*          *ZZ*${a.padEnd(15)}*ZZ*${b.padEnd(15)}*261207*1200*U*00401*000000001*0*T*>~`
  await fetch(`${BASE}/ingest/${cid}`, { method: 'POST', headers: { 'X-Api-Key': 'e2e-browser-key' }, body: isa('E2EUS', 'E2EPTR') + `GS*IN*E2EUS*E2EPTR*20261207*1200*${ctl}*X*004010~ST*810*0001~BIG*20261207*INV-ACK~SE*3*0001~GE*1*${ctl}~IEA*1*000000001~` })
  await sleep(4000)
  const find = async () => ((await call('GET', '/api/x12/acks?state=all')).body?.items ?? []).find(r => r.sender === 'E2EUS' && r.control === ctl)
  check((await find())?.ackStatus == null && !!(await find()), 'sent X12 group is recorded and waiting for its 997')
  await fetch(`${BASE}/ingest/${cid}`, { method: 'POST', headers: { 'X-Api-Key': 'e2e-browser-key' }, body: isa('E2EPTR', 'E2EUS') + `GS*FA*E2EPTR*E2EUS*20261207*1300*9*X*004010~ST*997*0001~AK1*IN*${ctl}~AK9*A*1*1*1~SE*4*0001~GE*1*9~IEA*1*000000002~` })
  await sleep(3000)
  check((await find())?.ackStatus === 'A', 'the partner\'s 997 marks the group accepted')
  await page.goto(`${BASE}/x12-acks`, { waitUntil: 'networkidle0' })
  await page.waitForSelector('[data-testid="x12-acks"]')
  check(await page.$('[data-testid="ack-overdue"]') !== null && (await page.$$('[data-testid="x12-acks"] tbody tr')).length > 0, '997 tracking page shows the counts and the groups')
  await page.screenshot({ path: path.join(SHOTS, 'x12-acks.png') })

  // 10) Rule Builder (no code): accept only 810 invoices; an 850 order is filtered out
  const ch = (await call('GET', `/api/channels/${cid}`)).body
  ch.config.filter = { language: 'mirth', code: '', enabled: true, rules: [{ operator: 'AND', field: 'ST.01', condition: 'equals', values: ['810'], ignoreCase: false, name: '', enabled: true }] }
  const saved = await call('PUT', `/api/channels/${cid}`, { name: ch.name, description: ch.description, config: ch.config })
  check(saved.status === 200, `filter rules saved (${saved.status} ${JSON.stringify(saved.body?.error ?? '')})`)
  await call('POST', `/api/channels/${cid}/deploy`)
  await sleep(1500)
  const r810 = await call('POST', `/api/channels/${cid}/send`, { content: X12.replace('INV-E2E-1', 'INV-RULE-810') })
  const r850 = await call('POST', `/api/channels/${cid}/send`, { content: X12.replace('ST*810', 'ST*850').replace('INV-E2E-1', 'INV-RULE-850') })
  check(r810.body?.status !== 'FILTERED' && r850.body?.status === 'FILTERED', `rule ST.01 equals 810: 810 passes (${r810.body?.status}), 850 is filtered (${r850.body?.status})`)
  const bad = await call('PUT', `/api/channels/${cid}`, { name: ch.name, description: ch.description, config: { ...ch.config, filter: { ...ch.config.filter, rules: [{ operator: 'AND', field: 'x"];alert(1)//', condition: 'exists', values: [], ignoreCase: false, name: '', enabled: true }] } } })
  check(bad.status === 400, 'a field path that is not a path is refused')
  await page.goto(`${BASE}/channels/${cid}`, { waitUntil: 'networkidle0' })
  await page.evaluate(() => [...document.querySelectorAll('[role="tab"], .tabs button, a')].find(b => b.textContent.trim() === 'Filter & transform')?.click())
  await sleep(800)
  check(await page.$('[data-testid="rule-builder"]') !== null, 'the channel editor shows the Rule Builder with the saved rule')
  await page.screenshot({ path: path.join(SHOTS, 'rule-builder.png') })

  // 11) Schedules: next run time, Run now and run history
  const sch = await call('POST', '/api/schedules', { name: `E2E schedule ${Date.now()}`, channelId: cid, cron: '0 6 * * 1-5', timezone: 'Asia/Kolkata', enabled: true, catchUp: true })
  check(sch.status === 201 && sch.body?.catchUp === true, 'schedule with catch-up created')
  const listed = (await call('GET', '/api/schedules')).body.find(x => x.id === sch.body.id)
  check(!!listed?.nextRunAt, `next run time shown (${listed?.nextRunAt})`)
  const runNow = await call('POST', `/api/schedules/${sch.body.id}/run`)
  check(runNow.status === 409, `Run now on an HTTP channel explains that it cannot check for data (${runNow.status})`)
  await page.goto(`${BASE}/schedules`, { waitUntil: 'networkidle0' })
  await page.screenshot({ path: path.join(SHOTS, 'schedules.png') })
  await call('DELETE', `/api/schedules/${sch.body.id}`)

  // 12) export the messages of a search and import them again through Send message
  const exp = await fetch(`${BASE}/api/messages/export?channelId=${cid}&q=INV-RULE-810`, { headers: { Authorization: `Bearer ${token}` } })
  const file = await exp.json()
  check(file.format === 'nexbridge-messages' && file.count === 1 && file.messages[0].raw.includes('INV-RULE-810'), `export has the message with its content (${file.count})`)
  const tmp = path.join(SHOTS, 'export-for-import.json'); fs.writeFileSync(tmp, JSON.stringify(file))
  await page.goto(`${BASE}/message-browser?channelId=${cid}`, { waitUntil: 'networkidle0' })
  await page.click('[data-testid="mb-send"]')
  await page.waitForSelector('[data-testid="send-message"] input[type="file"]')
  const input = await page.$('[data-testid="send-message"] input[type="file"]'); await input.uploadFile(tmp)
  await sleep(800)
  await page.evaluate(() => [...document.querySelectorAll('[data-testid="send-message"] button')].find(b => b.textContent === 'Process message').click())
  await page.waitForSelector('[data-testid="send-results"] tbody tr', { timeout: 15000 })
  const again = await call('GET', `/api/messages?channelId=${cid}&q=INV-RULE-810`)
  check(again.body?.total === 2, `imported message processed again (${again.body?.total} copies)`)
  fs.unlinkSync(tmp)

  // 13) EDI guides: the 837P pack is listed, a made-up claim with a bad NPI is caught with its loop, and the 999 is shown
  await page.goto(`${BASE}/guides`, { waitUntil: 'networkidle0' })
  await page.waitForSelector('[data-testid="guides-list"] tbody tr')
  check((await page.$eval('[data-testid="guides-list"]', t => t.textContent)).includes('005010X222A1'), 'Guides page lists the 837P guide')
  await page.evaluate(() => [...document.querySelectorAll('[data-testid="guides-list"] button')].find(b => b.textContent === 'Details').click())
  await page.waitForSelector('[data-testid="guide-detail"] .gt-row')
  check((await page.$eval('[data-testid="guide-detail"]', d => d.textContent)).includes('2010AA'), 'guide detail shows the loop tree')
  const badClaim = 'ISA*00*          *00*          *ZZ*TGJ23          *ZZ*66783JJT       *260102*1200*^*00501*000000001*0*T*:~GS*HC*TGJ23*66783JJT*20260102*1200*1*X*005010X222A1~ST*837*0001*005010X222A1~BHT*0019*00*0123*20260102*1200*CH~NM1*41*2*TEST SUBMITTER*****46*TGJ23~PER*IC*JERRY*TE*3055552222~NM1*40*2*TEST RECEIVER*****46*66783JJT~HL*1**20*1~NM1*85*2*TEST CLINIC*****XX*1234567890~N3*123 MAIN ST~N4*ANYTOWN*PA*174091234~REF*EI*123456789~HL*2*1*22*0~SBR*P*18*******CI~NM1*IL*1*DOE*JANE****MI*M12345~N3*456 OAK ST~N4*ANYTOWN*PA*174091234~DMG*D8*19800101*F~NM1*PR*2*TEST PAYER*****PI*12345~CLM*PCN001*100***11:B:1*Y*A*Y*Y~HI*ABK:J449~LX*1~SV1*HC:99213*100*UN*1***1~DTP*472*D8*20260101~SE*23*0001~GE*1*1~IEA*1*000000001~'
  await page.$eval('[data-testid="guide-check"] textarea', (el, v) => { const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }, badClaim)
  await page.evaluate(() => [...document.querySelectorAll('[data-testid="guide-check"] button')].find(b => b.textContent === 'Check').click())
  await page.waitForSelector('[data-testid="guide-verdict"]', { timeout: 15000 })
  const issuesText = await page.$eval('[data-testid="guide-issues"]', t => t.textContent)
  check(issuesText.includes('2000A/2010AA/NM1') && issuesText.includes('I12') && issuesText.includes('NPI'), 'checking a claim shows the bad NPI with its loop and code')
  check((await page.$eval('[data-testid="guide-check"]', d => d.textContent)).includes('IK4*9*67*I12*1234567890'), 'the 999 it would send is shown')
  await page.screenshot({ path: path.join(SHOTS, 'guides.png'), fullPage: true })
  await page.goto(`${BASE}/channels/${cid}`, { waitUntil: 'networkidle0' })
  await page.evaluate(() => [...document.querySelectorAll('[role="tab"], .tabs button, a')].find(b => b.textContent.trim() === 'Filter & transform')?.click())
  await sleep(600)
  await page.evaluate(() => [...document.querySelectorAll('label')].find(l => l.textContent.includes('Incoming messages are X12 files'))?.querySelector('input')?.click())
  await sleep(400)
  check(await page.$('[data-testid="x12-guide"]') !== null && (await page.$eval('[data-testid="x12-guide"]', s => s.textContent)).includes('005010X222A1'), 'the channel editor offers the implementation guides')
} finally {
  await browser.close()
  await call('POST', `/api/channels/${cid}/undeploy`)
  await call('DELETE', `/api/channels/${cid}`)
}
console.log(failures ? `${failures} CHECK(S) FAILED` : 'ALL BROWSER CHECKS PASSED')
process.exit(failures ? 1 : 0)
