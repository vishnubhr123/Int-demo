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
  await page.evaluate(() => [...document.querySelectorAll('[data-testid="guides-list"] tbody tr')].find(r => r.textContent.includes('005010X222A1')).querySelector('button').click())
  await page.waitForFunction(() => document.querySelector('[data-testid="guide-detail"]')?.textContent.includes('2010AA'), { timeout: 10000 }).catch(() => {})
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
  // 13b) partner overlays: the editor says at once whether the overlay only tightens the guide
  await page.goto(`${BASE}/guides`, { waitUntil: 'networkidle0' })
  await page.evaluate(() => [...document.querySelectorAll('[data-testid="overlays"] button')].find(b => b.textContent === 'New overlay')?.click())
  await page.waitForSelector('[data-testid="overlay-ok"]', { timeout: 10000 }).catch(() => {})
  check(await page.$('[data-testid="overlay-ok"]') !== null, 'the overlay template is accepted as tightening the guide')
  await page.$eval('[data-testid="overlay-form"] textarea', el => { const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(el, '{ "guide": "005010X222A1", "elements": [ { "path": "2300/CLM/01", "usage": "S" } ] }'); el.dispatchEvent(new Event('input', { bubbles: true })) })
  await page.waitForSelector('[data-testid="overlay-problems"]', { timeout: 10000 }).catch(() => {})
  check(await page.$('[data-testid="overlay-problems"]') !== null && (await page.$eval('[data-testid="overlay-problems"]', d => d.textContent)).includes('cannot make it optional'), 'loosening a required element is shown as a problem before saving')
  await page.keyboard.press('Escape')
  // 15) business transactions: the page lists them and shows the built-in processes
  await page.goto(`${BASE}/transactions`, { waitUntil: 'networkidle0' })
  check(await page.$('[data-testid="transactions"]') !== null, 'the Transactions page lists business transactions')
  await page.evaluate(() => [...document.querySelectorAll('.ptabs button, [role="tab"]')].find(b => b.textContent.startsWith('Processes'))?.click())
  await page.waitForSelector('[data-testid="process-definitions"] tbody tr', { timeout: 10000 }).catch(() => {})
  const procs = await page.$eval('[data-testid="process-definitions"]', d => d.textContent).catch(() => '')
  check(procs.includes('Order to invoice') && procs.includes('Claim to payment'), 'the built-in processes Order to invoice and Claim to payment are there')
  // 16) partner portal: staff page lists the partner; the partner signs in (two-step) and sees only its portal
  {
    const crypto = await import('node:crypto')
    const totp = (secret, step) => {
      const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '', bytes = []
      for (const ch of secret) bits += A.indexOf(ch).toString(2).padStart(5, '0')
      for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2))
      const ctr = Buffer.alloc(8); ctr.writeBigUInt64BE(BigInt(step))
      const h = crypto.createHmac('sha1', Buffer.from(bytes)).update(ctr).digest(); const o = h[h.length - 1] & 15
      return String(((h.readUInt32BE(o) & 0x7fffffff) % 1000000)).padStart(6, '0')
    }
    const stamp = Date.now()
    const pp = await call('POST', '/api/portal-partners', { name: `E2E partner ${stamp}`, isaIds: [`E2EP${stamp % 100000}`], testChannelId: cid })
    check(pp.status === 201, `portal partner created (${pp.status})`)
    const inv = await call('POST', `/api/portal-partners/${pp.body.id}/users`, { email: `e2e-${stamp}@partner.test` })
    const email = `e2e-${stamp}@partner.test`, pw = 'Partner!Strong#Pass77'
    const post = async (url, body, tok) => { const r = await fetch(BASE + url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(tok ? { Authorization: `Bearer ${tok}` } : {}) }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) } }
    let t1 = (await post('/api/auth/login', { email, password: inv.body.temporaryPassword })).body.token
    await post('/api/auth/change-password', { currentPassword: inv.body.temporaryPassword, newPassword: pw }, t1)
    const t2 = (await post('/api/auth/login', { email, password: pw })).body.token
    const ctx = await browser.createBrowserContext()
    const pPage = await ctx.newPage()
    await pPage.goto(BASE + '/login-bootstrap', { waitUntil: 'domcontentloaded' })
    await pPage.evaluate(t => localStorage.setItem('nb.token', t), t2)
    await pPage.goto(BASE + '/', { waitUntil: 'networkidle0' })
    check(await pPage.$('[data-testid="partner-mfa"]') !== null, 'a new partner user is asked to set up two-step sign-in first')
    const secret = (await post('/api/auth/mfa/setup', {}, t2)).body.secret
    const step = Math.floor(Date.now() / 30000)
    await post('/api/auth/mfa/enable', { code: totp(secret, step) }, t2)
    const t3 = (await post('/api/auth/login', { email, password: pw, code: totp(secret, step + 1) })).body.token
    await pPage.evaluate(t => localStorage.setItem('nb.token', t), t3)
    await pPage.goto(BASE + '/', { waitUntil: 'networkidle0' })
    await pPage.waitForSelector('[data-testid="partner-files"]', { timeout: 10000 }).catch(() => {})
    check(await pPage.$('[data-testid="partner-files"]') !== null, 'the partner sees its own portal (files), not the staff console')
    check(await pPage.$('nav.side, .sidebar, [data-testid="channels"]') === null, 'no staff menu in the partner portal')
    await pPage.evaluate(() => [...document.querySelectorAll('.pp-tabs button')].find(b => b.textContent === 'Send a file')?.click())
    check(await pPage.waitForSelector('[data-testid="partner-upload"]', { timeout: 5000 }).then(() => true).catch(() => false), 'the partner can open Send a file')
    await ctx.close()
    await page.goto(`${BASE}/portal-partners`, { waitUntil: 'networkidle0' })
    check((await page.$eval('[data-testid="portal-partners"]', d => d.textContent).catch(() => '')).includes(`E2E partner ${stamp}`), 'staff see the partner on the Partner portal page')
    await call('DELETE', `/api/portal-partners/${pp.body.id}`)
  }
  // 17) API tokens: created on the page, shown once, then usable for its scope only
  {
    await page.goto(`${BASE}/api-tokens`, { waitUntil: 'networkidle0' })
    await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === 'New token').click())
    await page.waitForSelector('[data-testid="token-form"] input')
    await page.type('[data-testid="token-form"] input', `e2e token ${Date.now()}`)
    await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="token-form"] label')].some(l => l.textContent.includes('channels:read')))
    await page.evaluate(() => [...document.querySelectorAll('[data-testid="token-form"] label')].find(l => l.textContent.includes('channels:read')).querySelector('input').click())
    await page.evaluate(() => [...document.querySelectorAll('[data-testid="token-form"] button')].find(b => b.textContent === 'Create token').click())
    await page.waitForSelector('[data-testid="new-token"]', { timeout: 5000 }).catch(() => {})
    const tok = await page.$eval('[data-testid="new-token"]', i => i.value).catch(() => '')
    check(tok.startsWith('nbt_'), 'a new API token is shown once')
    const ok = await fetch(BASE + '/api/channels', { headers: { Authorization: `Bearer ${tok}` } })
    const no = await fetch(BASE + '/api/channels', { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: '{}' })
    check(ok.status === 200 && no.status === 403, `the token reads channels but cannot change them (${ok.status}/${no.status})`)
    await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === 'Done').click())
    await page.waitForFunction(() => !document.querySelector('[data-testid="new-token"]'))
    const listed = await page.$eval('[data-testid="api-tokens"]', d => d.textContent)
    check(listed.includes(tok.slice(0, 14)) && !listed.includes(tok), 'the list shows the prefix, not the token')
  }
  // 18) mapping version diff in the Mapping Studio
  {
    const name = `e2e diff ${Date.now()}`
    const def = (rules) => ({ sourceFormat: 'json', targetFormat: 'json', rules })
    const m = await call('POST', '/api/mappings', { name, definition: def([{ target: 'a', constant: '1' }]) })
    await call('PUT', `/api/mappings/${m.body.id}`, { name, definition: def([{ target: 'a', constant: '2' }, { target: 'b', sources: ['x'] }]) })
    await page.goto(`${BASE}/mappings/${m.body.id}`, { waitUntil: 'networkidle0' })
    await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === '4. Review & publish').click())
    await page.waitForFunction(() => [...document.querySelectorAll('button')].some(b => b.textContent === 'Compare with previous'), { timeout: 10000 }).catch(() => {})
    await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === 'Compare with previous').click())
    await page.waitForFunction(() => document.querySelector('[data-testid="mapping-diff"] table'), { timeout: 10000 }).catch(() => {})
    const diff = await page.$eval('[data-testid="mapping-diff"]', d => d.textContent).catch(() => '')
    check(diff.includes('added') && diff.includes('changed'), 'the Mapping Studio compares two versions rule by rule')
    await call('DELETE', `/api/mappings/${m.body.id}`)
  }
  // 19) Environments: import preview of an exported folder, a release with its items, Git settings
  {
    const zip = await fetch(BASE + '/api/workspace/export.zip', { headers: { Authorization: `Bearer ${token}` } })
    check(zip.ok, `the configuration exports as a zip (${zip.status})`)
    const zipPath = path.join(SHOTS, 'workspace-e2e.zip')
    fs.writeFileSync(zipPath, Buffer.from(await zip.arrayBuffer()))
    await page.goto(`${BASE}/environments`, { waitUntil: 'networkidle0' })
    const input = await page.$('[data-testid="ws-upload"]')
    await input.uploadFile(zipPath)
    await page.waitForSelector('[data-testid="plan"]', { timeout: 15000 }).catch(() => {})
    const plan = await page.$eval('[data-testid="plan"]', d => d.textContent).catch(() => '')
    check(plan.includes('Nothing to change') || plan.includes('0 change(s)'), 'importing the folder just exported shows no changes')
    await page.evaluate(() => [...document.querySelectorAll('.tabs button')].find(b => b.textContent === 'Releases').click())
    await page.waitForSelector('[data-testid="releases"]')
    await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === 'New release').click())
    await page.waitForSelector('[data-testid="release-form"] input')
    const rname = `e2e release ${Date.now()}`
    await page.type('[data-testid="release-form"] input', rname)
    await page.waitForFunction(n => [...document.querySelectorAll('[data-testid="release-form"] label')].some(l => l.textContent.trim() === n), { timeout: 10000 }, name).catch(() => {})
    await page.evaluate(n => [...document.querySelectorAll('[data-testid="release-form"] label')].find(l => l.textContent.trim() === n)?.querySelector('input').click(), name)
    await page.evaluate(() => [...document.querySelectorAll('[data-testid="release-form"] button')].find(b => b.textContent === 'Create release').click())
    await page.waitForFunction(n => document.querySelector('[data-testid="releases"]')?.textContent.includes(n), { timeout: 10000 }, rname).catch(() => {})
    const rel = await page.$eval('[data-testid="releases"]', d => d.textContent).catch(() => '')
    check(rel.includes(rname) && rel.includes(name), 'a release is created with the chosen channel')
    await page.evaluate(() => [...document.querySelectorAll('.tabs button')].find(b => b.textContent === 'Git').click())
    check(await page.waitForSelector('[data-testid="git-settings"]', { timeout: 5000 }).then(() => true).catch(() => false), 'the Git tab shows the repository settings')
  }
  // 20) Security page: passkeys, company settings, legal holds and break-glass
  {
    const hold = await call('POST', '/api/legal-holds', { name: `E2E hold ${Date.now()}`, reason: 'browser check LH-1', channelId: cid })
    check(hold.status === 201, `legal hold placed (${hold.status})`)
    await page.goto(`${BASE}/security`, { waitUntil: 'networkidle0' })
    for (const id of ['my-keys', 'security-policies', 'legal-holds', 'break-glass'])
      check(await page.waitForSelector(`[data-testid="${id}"]`, { timeout: 8000 }).then(() => true).catch(() => false), `the Security page shows ${id}`)
    const holds = await page.$eval('[data-testid="legal-holds"]', d => d.textContent).catch(() => '')
    check(holds.includes('browser check LH-1'), 'the legal hold is listed with its reason')
    await call('POST', `/api/legal-holds/${hold.body.id}/release`, { reason: 'browser check done' })
  }
  // 21) import any file: a Mirth channel saved as .txt and a NexBridge channel file, from the Channels page
  {
    const tag = `E2E any ${Date.now()}`
    const dir = path.join(SHOTS, 'import-any'); fs.mkdirSync(dir, { recursive: true })
    const mirth = `<channel version="4.1.0"><id>e2e-${Date.now()}</id><name>${tag} mirth</name><sourceConnector><transportName>Channel Reader</transportName><properties class="com.mirth.connect.connectors.vm.VmReceiverProperties"/><enabled>true</enabled></sourceConnector><destinationConnectors><connector><name>Out</name><enabled>true</enabled><transportName>File Writer</transportName><properties class="com.mirth.connect.connectors.file.FileDispatcherProperties"><scheme>FILE</scheme><host>out</host><outputPattern>a.txt</outputPattern></properties></connector></destinationConnectors></channel>`
    fs.writeFileSync(path.join(dir, 'mirth-channel.txt'), mirth)
    const exp = await (await fetch(`${BASE}/api/channels/${cid}/export`, { headers: { Authorization: `Bearer ${token}` } })).json()
    exp.name = `${tag} nb`
    fs.writeFileSync(path.join(dir, 'nexbridge-channel.json'), JSON.stringify(exp))
    await page.goto(`${BASE}/channels`, { waitUntil: 'networkidle0' })
    const inp = await page.$('[data-testid="import-channel-files"]')
    await inp.uploadFile(path.join(dir, 'mirth-channel.txt'), path.join(dir, 'nexbridge-channel.json'))
    await page.waitForFunction(() => document.querySelector('[data-testid=import-result]')?.innerText.includes('channel(s) found'), { timeout: 20000 }).catch(() => {})
    const found = await page.$eval('[data-testid=import-result]', d => d.innerText).catch(() => '')
    check(found.includes('2 channel(s) found') && found.includes('Mirth channels') && found.includes('NexBridge channel'), 'any file type is recognised by its content (Mirth XML as .txt, NexBridge JSON)')
    await page.evaluate(() => [...document.querySelectorAll('[data-testid=import-result] button')].find(b => b.textContent === 'Create').click())
    await page.waitForFunction(() => document.querySelector('[data-testid=import-result]')?.innerText.includes('Created "'), { timeout: 20000 }).catch(() => {})
    const list = (await call('GET', '/api/channels')).body
    const mine = list.filter(c => c.name.startsWith(tag))
    check(mine.length === 2, `both channels are created (${mine.length})`)
    for (const c of mine) await call('DELETE', `/api/channels/${c.id}`)
    await page.keyboard.press('Escape')
  }
  // 14) error e-mails like Mirth: one mail per error, with a preview built from a real error
  await page.goto(`${BASE}/alerts`, { waitUntil: 'networkidle0' })
  await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('New alert')).click())
  await page.waitForSelector('[data-testid="each-error"] input')
  await page.click('[data-testid="each-error"] input')
  await page.waitForSelector('[data-testid="error-preview"] pre', { timeout: 10000 })
  const prev = await page.$eval('[data-testid="error-preview"]', d => d.textContent)
  check(prev.includes('Error Message - ') && prev.includes('CONNECTOR:'), 'the error alert shows a preview of the e-mail with the full details')
  check((await page.$$('[data-testid="error-vars"] button')).length >= 10, 'the variables can be inserted with one click')
  await page.keyboard.press('Escape')
} finally {
  await browser.close()
  await call('POST', `/api/channels/${cid}/undeploy`)
  await call('DELETE', `/api/channels/${cid}`)
}
console.log(failures ? `${failures} CHECK(S) FAILED` : 'ALL BROWSER CHECKS PASSED')
process.exit(failures ? 1 : 0)
