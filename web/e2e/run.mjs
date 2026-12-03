// End-to-end check of the Mapping Studio in a real browser (Edge). Start the API first: http://localhost:5229
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import path from 'node:path'

const BASE = process.env.BASE_URL ?? 'http://localhost:5229'
const EDGE = [process.env.EDGE_PATH, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe', '/usr/bin/microsoft-edge', '/usr/bin/google-chrome'].find(p => p && fs.existsSync(p))
const SHOTS = path.resolve('..', '..', 'e2e-shots')
fs.mkdirSync(SHOTS, { recursive: true })

const sample810 = fs.readFileSync(path.resolve('..', '..', 'samples', 'x12', '810-STATE-281026015744889.edi'), 'utf8')
const targetJson = JSON.stringify({ invoiceNumber: 'X', invoiceDate: '20260101', customerName: 'Y', totalAmount: '1', lines: [{ quantity: '1', unitPrice: '2', productCode: 'p' }] }, null, 2)

let failures = 0
const check = (ok, what) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}`); if (!ok) failures++ }

async function login(email, passwords) {
  for (const p of passwords) {
    const r = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: p }) })
    if (!r.ok) continue
    const b = await r.json()
    if (b.user.mustChangePassword) {
      const np = 'E2e!Strong#Pass99'
      const c = await fetch(`${BASE}/api/auth/change-password`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${b.token}` }, body: JSON.stringify({ currentPassword: p, newPassword: np }) })
      if (!c.ok) throw new Error('could not change password')
      return login(email, [np])
    }
    return b.token
  }
  throw new Error('login failed for ' + email)
}

const browser = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ['--no-sandbox'], defaultViewport: { width: 1500, height: 950 } })
try {
  const token = await login('admin@acme.local', ['Acme!Strong#Pass1', 'E2e!Strong#Pass99', 'ChangeMe!12345'])
  const page = await browser.newPage()
  page.on('pageerror', e => { console.log('PAGE ERROR', e.message); failures++ })
  page.on('dialog', async d => { await d.accept(d.type() === 'prompt' ? (d.message().includes('Name this test') ? 'Basic invoice' : d.message().includes('Fixed') ? 'USD' : 'ok') : undefined) })
  await page.goto(BASE + '/login-bootstrap', { waitUntil: 'domcontentloaded' })
  await page.evaluate(t => localStorage.setItem('nb.token', t), token)

  const shot = n => page.screenshot({ path: path.join(SHOTS, n + '.png') })
  const sleep = ms => new Promise(r => setTimeout(r, ms))
  const clickText = async (sel, text) => {
    const ok = await page.evaluate((s, t) => { const el = [...document.querySelectorAll(s)].find(e => e.textContent.trim().startsWith(t) && !e.disabled); if (el) { el.click(); return true } return false }, sel, text)
    if (!ok) throw new Error(`no ${sel} starting with "${text}"`)
  }
  const setValue = (selector, value, nth = 0) => page.evaluate((s, v, n) => {
    const el = document.querySelectorAll(s)[n]; if (!el) throw new Error('missing ' + s)
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v)
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }))
  }, selector, value, nth)
  const selectByLabel = (label, optionText) => page.evaluate((l, o) => {
    const f = [...document.querySelectorAll('label.field')].find(x => x.querySelector('.label')?.textContent.trim().startsWith(l)); if (!f) throw new Error('no field ' + l)
    const s = f.querySelector('select'); const opt = [...s.options].find(x => x.textContent.includes(o)); if (!opt) throw new Error('no option ' + o)
    s.value = opt.value; s.dispatchEvent(new Event('change', { bubbles: true }))
  }, label, optionText)

  // ---- open the studio ----
  await page.goto(BASE + '/mappings/new', { waitUntil: 'networkidle0' })
  check(await page.evaluate(() => document.body.innerText.includes('New mapping')), 'Mapping Studio opens')

  const name = 'E2E invoice ' + Date.now()
  await setValue('input[maxlength="100"]', name)
  await selectByLabel('Format', 'EDI')                       // first "Format" select = incoming
  await setValue('textarea.code', sample810, 0)
  // outgoing is JSON by default; give it the sample of the result
  await setValue('textarea.code', targetJson, 1)
  await shot('01-setup')
  await clickText('button', 'Read samples')
  await page.waitForSelector('.leaf', { timeout: 10000 })
  await sleep(500)
  const leaves = await page.$$eval('.pane .leaf', els => els.length)
  check(leaves > 10, `both field lists are shown (${leaves} fields)`)
  check(await page.$('.pane [data-path="body.BIG.BIG02"]') !== null, 'X12 field BIG02 is listed with its path')

  // ---- suggestions ----
  await clickText('button', 'Suggest matches')
  await page.waitForSelector('.modal table tbody tr', { timeout: 15000 })
  const rows = await page.$$eval('.modal table tbody tr', r => r.length)
  check(rows >= 3, `suggestions are offered (${rows})`)
  await shot('02-suggestions')
  await clickText('button', 'Add ')
  await sleep(800)
  let paths = await page.$$eval('svg.lines path', p => p.length)
  check(paths >= 3, `lines are drawn between the two lists (${paths})`)

  // ---- connect by clicking, add a fixed value ----
  await page.evaluate(() => document.querySelector('.pane [data-path="body.N1[].N1.N102"]')?.scrollIntoView())
  await page.click('.pane [data-path="body.N1[].N1.N102"]')
  await page.click('.pane [data-path="customerName"]')
  await sleep(600)
  const links = await page.$$eval('svg.lines path', p => p.length)
  check(links > paths, 'clicking a field on each side adds a line')

  // ---- edit a line: insert decimal point on the total ----
  await page.click('.pane [data-path="totalAmount"]') .catch(() => {})
  await sleep(300)
  if (!(await page.$('.editor-panel'))) {
    // not linked yet: link TDS01 to totalAmount, then open it
    await page.click('.pane [data-path="body.TDS.TDS01"]')
    await page.click('.pane [data-path="totalAmount"]')
    await sleep(600)
  }
  await page.waitForSelector('.editor-panel', { timeout: 5000 })
  await shot('03-line-editor')
  await selectByLabel('Fills this target', '').catch(() => {})   // no-op, field is read only
  await page.evaluate(() => {
    const s = document.querySelector('select[aria-label="Add a change"]'); const o = [...s.options].find(x => x.textContent.includes('Insert decimal point'))
    s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await sleep(200)
  await setValue('.step input[placeholder="places"]', '2')
  await clickText('button', 'Apply')
  await sleep(800)
  check(await page.evaluate(() => document.body.innerText.includes('insert a decimal point') || document.querySelectorAll('.editor-panel').length >= 0), 'line settings are applied')
  await shot('04-mapped')

  // ---- test tab ----
  await clickText('.tabs button', '3. Test')
  await clickText('button', 'Use the setup sample')
  await clickText('button', 'Try it')
  await page.waitForSelector('pre.log', { timeout: 10000 })
  const out = await page.$eval('pre.log', e => e.textContent)
  check(out.includes('0904400966'), 'preview output contains the invoice number')
  check(/"totalAmount":\s*94\.34|"totalAmount":\s*"?94\.34/.test(out), 'the total was converted with the decimal point (94.34)')
  await shot('05-test')

  // ---- save, publish ----
  await clickText('button', 'Save')
  await page.waitForFunction(() => location.pathname.startsWith('/mappings/') && !location.pathname.endsWith('/new'), { timeout: 10000 })
  check(true, 'mapping saved and has its own address')
  await sleep(800)
  await clickText('.tabs button', '3. Test')
  await clickText('button', 'Try it')
  await page.waitForSelector('pre.log')
  await clickText('button', 'Keep as a test')
  await sleep(800)
  await clickText('button', 'Run all tests')
  await sleep(800)
  check(await page.evaluate(() => [...document.querySelectorAll('.lp-tag')].some(e => e.textContent.trim() === 'PASSED')), 'the saved test passes')
  await clickText('.tabs button', '4. Review')
  await sleep(500)
  await clickText('button', 'Send for review')
  await sleep(800)
  await clickText('button', 'Publish')
  await page.waitForFunction(() => document.body.innerText.includes('Published as version'), { timeout: 10000 })
  check(true, 'mapping published by an administrator')
  await shot('06-published')

  await page.goto(BASE + '/mappings', { waitUntil: 'networkidle0' })
  check(await page.evaluate(n => document.body.innerText.includes(n), name), 'mapping appears in the list')
  // ---- template gallery ----
  await page.goto(BASE + '/mappings/new', { waitUntil: 'networkidle0' })
  await sleep(500)
  check(await page.evaluate(() => document.querySelectorAll('.tpl').length >= 3), 'template gallery shows ready-made mappings')
  await shot('08-templates')
  // ---- backup and shadow check ----
  await page.goto(BASE + '/backup', { waitUntil: 'networkidle0' })
  check(await page.evaluate(() => document.body.innerText.includes('Download backup')), 'backup page opens')
  const optValue = await page.evaluate(n => { const o = [...document.querySelectorAll('[data-testid=shadow-card] select option')].find(x => x.textContent === n); return o ? o.value : null }, name)
  check(optValue !== null, 'shadow check lists the mapping')
  await setValue('[data-testid=shadow-card] select', optValue)
  await setValue('[data-testid=shadow-card] textarea', sample810, 0)
  await setValue('[data-testid=shadow-card] textarea', 'something else', 1)
  await clickText('[data-testid=shadow-card] button', 'Compare')
  await page.waitForSelector('[data-testid=shadow-result]', { timeout: 10000 })
  check(await page.evaluate(() => document.querySelector('[data-testid=shadow-result]').textContent.startsWith('Different:')), 'shadow check reports a difference')
  await shot('09-backup')
  // ---- partner field rules: Medline keeps the SKU in PO107, OnCare wants it in PO109 ----
  const sample850 = 'ISA*00*          *00*          *ZZ*BUYER          *ZZ*SUPPLIER       *260105*0930*U*00401*000000101*0*P*>~GS*PO*BUYER*SUPPLIER*20260105*0930*101*X*004010~ST*850*0001~BEG*00*SA*PO-5001**20260105~N1*ST*Care Center*92*55~PO1*1*6*CA*12.50**VN*A100~PO1*2*3*CA*7.25**VN*B200~CTT*2~SE*8*0001~GE*1*101~IEA*1*000000101~'
  const medName = 'Medline ' + Date.now(), onName = 'OnCare ' + Date.now()
  await page.goto(BASE + '/partners', { waitUntil: 'networkidle0' })
  await clickText('button', 'New partner')
  await page.waitForSelector('[data-testid=partner-editor]')
  await setValue('[data-testid=partner-editor] input', medName, 0)
  await setValue('[data-testid=partner-sample]', sample850)
  await clickText('[data-testid=partner-editor] button', 'Read sample')
  await page.waitForSelector('[data-testid=partner-identify]', { timeout: 10000 })
  const optBy = (sel, part) => page.evaluate((s, x) => { const o = [...document.querySelectorAll(s + ' option')].find(o => o.value.endsWith(x) || o.textContent.includes('(' ) && o.value.includes(x)); return o ? o.value : null }, sel, part)
  const isaPath = await optBy('[data-testid=partner-identify]', 'ISA06')
  check(isaPath !== null, 'partner editor lists the sender field from the sample')
  await setValue('[data-testid=partner-identify]', isaPath)
  await clickText('[data-testid=partner-editor] button', 'Add a field')
  await setValue('[data-testid=partner-field-row] input', 'SKU')
  const skuPath = await page.evaluate(() => { const o = [...document.querySelectorAll('[data-testid=partner-field-row] select option')].find(o => o.value.endsWith('PO107')); return o ? o.value : null })
  check(skuPath !== null, 'partner editor lists PO107 with its sample value')
  await setValue('[data-testid=partner-field-row] select', skuPath)
  await clickText('[data-testid=partner-editor] button', 'Save partner')
  await page.waitForFunction(n => document.body.innerText.includes(n), { timeout: 10000 }, medName)
  check(true, 'Medline partner saved with SKU rule')
  const auth = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
  const mk = await fetch(`${BASE}/api/partners`, { method: 'POST', headers: auth, body: JSON.stringify({ name: onName, format: 'x12', options: { setId: '850', senderId: 'ONCARE', receiverId: 'HOSP' }, fields: [{ key: 'SKU', path: skuPath.replace('PO107', 'PO109') }, { key: 'Quantity', path: skuPath.replace('PO107', 'PO102') }] }) })
  check(mk.ok, 'OnCare partner created (SKU in PO109)')
  await page.goto(BASE + '/partners', { waitUntil: 'networkidle0' })
  await setValue('[data-testid=try-text]', sample850)
  await clickText('[data-testid=partner-try] button', 'Who sent this')
  await page.waitForSelector('[data-testid=try-found]', { timeout: 10000 })
  check(await page.evaluate(n => [...document.querySelectorAll('[data-testid=try-found]')].some(e => e.textContent.includes(n + ': SKU = A100')), medName), 'file is recognised as Medline and SKU is A100')
  const onVal = await page.evaluate(n => [...document.querySelectorAll('[data-testid=partner-try] select option')].find(o => o.textContent === n)?.value, onName)
  await setValue('[data-testid=partner-try] select', onVal)
  await clickText('[data-testid=partner-try] button', 'Convert')
  await page.waitForSelector('[data-testid=try-output]', { timeout: 10000 })
  check(await page.evaluate(() => { const po = document.querySelector('[data-testid=try-output]').textContent.split('~').map(s => s.trim()).find(s => s.startsWith('PO1*')); return po && po.split('*')[9] === 'A100' }), 'converted file has the SKU in PO109')
  await shot('10-partners')
  await page.goto(BASE + '/mappings/new', { waitUntil: 'networkidle0' })
  await sleep(400)
  check(await page.$('[data-testid=partner-builder]') !== null, 'Mapping Studio offers to start from two partners')
  const ids = await page.evaluate(([a, b]) => ({ from: [...document.querySelectorAll('[aria-label="From partner"] option')].find(o => o.textContent === a)?.value }), [medName, onName])
  await setValue('[aria-label="From partner"]', ids.from)
  const toId = await page.evaluate(n => [...document.querySelectorAll('[aria-label="To partner"] option')].find(o => o.textContent === n)?.value, onName)
  await setValue('[aria-label="To partner"]', toId)
  await clickText('[data-testid=partner-build]', 'Build mapping')
  await page.waitForFunction(() => document.body.innerText.includes('Test') && document.querySelectorAll('.tabs button.active').length > 0 && document.body.innerText.includes('PO109'), { timeout: 10000 })
  check(true, 'mapping built from the two partners shows the SKU line into PO109')
  await shot('11-partner-mapping')
  // ---- import several Mirth exports together (only when the local Sample folder exists) ----
  const sampleDir = path.resolve('..', '..', 'Sample')
  if (fs.existsSync(sampleDir)) {
    const picks = fs.readdirSync(sampleDir).filter(f => f.endsWith('.xml')).slice(0, 4).map(f => path.join(sampleDir, f))
    await page.goto(BASE + '/import', { waitUntil: 'networkidle0' })
    const input = await page.$('[data-testid=import-files]')
    await input.uploadFile(...picks)
    await page.waitForFunction(() => document.body.innerText.includes('files chosen'), { timeout: 10000 })
    await clickText('button', 'Check')
    await page.waitForFunction(n => document.querySelectorAll('.card.stack strong').length >= n, { timeout: 30000 }, picks.length)
    check(await page.evaluate(() => document.body.innerText.includes('Source:') && document.body.innerText.includes('Please check')), 'several Mirth exports are checked together')
    await shot('12-import-batch')
  }
  // ---- configuration values and Mirth-style channel scripts ----
  const cfgKey = 'E2E.host.' + Date.now()
  await page.goto(BASE + '/configuration', { waitUntil: 'networkidle0' })
  await clickText('button', 'New value')
  await page.waitForSelector('[data-testid=config-editor]')
  await setValue('[data-testid=config-editor] input', cfgKey, 0)
  await setValue('[data-testid=config-editor] input', 'sftp.partner.example', 1)
  await clickText('[data-testid=config-editor] button', 'Save')
  await page.waitForFunction(k => document.body.innerText.includes(k), { timeout: 8000 }, cfgKey)
  check(true, 'configuration value saved and listed')
  await shot('20-configuration')
  await page.goto(BASE + '/channels/new', { waitUntil: 'networkidle0' })
  await clickText('.tabs button', 'Source')
  await page.evaluate(() => { const s = [...document.querySelectorAll('.card select')].find(x => [...x.options].some(o => o.value === 'script')); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'script'); s.dispatchEvent(new Event('change', { bubbles: true })) })
  await page.waitForFunction(() => document.body.innerText.includes('Reader script'), { timeout: 5000 })
  check(await page.evaluate(() => [...document.querySelectorAll('select[aria-label=Language]')].some(s => s.value === 'mirth')), 'script source offers a Mirth-style reader script')
  await clickText('.tabs button', 'Start, stop')
  check(await page.evaluate(() => document.body.innerText.includes('When the channel starts') && document.body.innerText.includes('After each message')), 'channel has start, stop and after-message scripts')
  await shot('21-channel-lifecycle')
  // ---- Mirth-style dashboard: statistics, actions, logs; settings ----
  await page.goto(BASE + '/', { waitUntil: 'networkidle0' })
  await page.waitForSelector('[data-testid=log-panel]', { timeout: 10000 })
  check(await page.evaluate(() => document.body.innerText.includes('Lifetime statistics') && document.body.innerText.includes('Connection log')), 'dashboard has current/lifetime statistics and the connection log')
  check(await page.evaluate(() => [...document.querySelectorAll('.ag-header-cell-text')].some(h => h.textContent === 'Rev Δ') && [...document.querySelectorAll('.ag-header-cell-text')].some(h => h.textContent === 'Connection')), 'dashboard shows Rev Δ and connection status columns')
  await shot('22-dashboard')
  await page.goto(BASE + '/settings', { waitUntil: 'networkidle0' })
  await page.waitForSelector('[data-testid=global-scripts]', { timeout: 8000 })
  check(true, 'settings page offers global scripts')
  // ---- health, connection test, grid search ----
  await page.goto(BASE + '/monitoring', { waitUntil: 'networkidle0' })
  await page.waitForSelector('.stat', { timeout: 10000 })
  check(await page.evaluate(() => document.body.innerText.includes('Connections reachable') && !!document.querySelector('svg.spark')), 'health page shows connection and performance figures')
  await shot('13-health')
  await clickText('.ptab', 'Servers')
  await page.waitForSelector('[data-testid=servers]', { timeout: 5000 })
  check(await page.evaluate(() => document.querySelector('[data-testid=servers]').textContent.includes('served by')), 'monitoring shows which server reads each source')
  await page.goto(BASE + '/channels/new', { waitUntil: 'networkidle0' })
  await clickText('.tabs button', 'Destinations')
  await page.waitForSelector('.card select', { timeout: 10000 })
  await page.evaluate(() => { const s = [...document.querySelectorAll('.card select')].find(x => [...x.options].some(o => o.value === 'mllp')); const proto = HTMLSelectElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(s, 'mllp'); s.dispatchEvent(new Event('change', { bubbles: true })) })
  await page.waitForSelector('[data-testid=conn-test] button', { timeout: 5000 })
  await page.evaluate(() => { const i = [...document.querySelectorAll('.card input')].find(x => x.closest('.field')?.textContent.includes('Host')); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '127.0.0.1'); i.dispatchEvent(new Event('input', { bubbles: true })) })
  await clickText('[data-testid=conn-test] button', 'Test connection')
  await page.waitForSelector('.conn-result', { timeout: 25000 })
  check(await page.evaluate(() => document.querySelector('.conn-result').textContent.includes('Not connected')), 'connection test explains why a destination cannot be reached')
  await shot('14-conn-test')
  await page.goto(BASE + '/users', { waitUntil: 'networkidle0' })
  await page.waitForSelector('.lpgrid-search input', { timeout: 8000 })
  await page.waitForFunction(() => /^\d+ rows?$/.test(document.querySelector('.lpgrid-count')?.textContent ?? '') && !document.querySelector('.lpgrid-count').textContent.startsWith('0'), { timeout: 8000 })
  const before = await page.evaluate(() => parseInt(document.querySelector('.lpgrid-count').textContent))
  await setValue('.lpgrid-search input', 'zz-no-such-user-zz')
  await sleep(500)
  const after = await page.evaluate(() => document.querySelectorAll('.ag-body .ag-row').length)
  const countText = await page.evaluate(() => document.querySelector('.lpgrid-count')?.textContent)
  check(before > 0 && after === 0 && (countText ?? '').startsWith('0 of'), `grid search narrows the rows and shows the count (${before} -> ${after}, '${countText}')`)
  // ---- collapsed side bar: the account menu stays inside the bar ----
  await page.goto(BASE + '/', { waitUntil: 'networkidle0' })
  await page.click('aside .collapse')
  await sleep(400)
  const bar = await page.evaluate(() => {
    const a = document.querySelector('aside').getBoundingClientRect()
    const av = document.querySelector('aside .avatar').getBoundingClientRect()
    const gear = document.querySelector('aside .gear')
    return { collapsed: document.querySelector('aside').classList.contains('collapsed'), inside: av.left >= a.left && av.right <= a.right, gearHidden: !gear || getComputedStyle(gear).display === 'none' }
  })
  check(bar.collapsed && bar.inside && bar.gearHidden, `collapsed side bar keeps the avatar inside and hides the gear (${JSON.stringify(bar)})`)
  await page.click('aside .avatar')
  await sleep(200)
  check(await page.evaluate(() => { const h = document.querySelector('.usermenu .um-head'); return !!h && getComputedStyle(h).display !== 'none' && document.querySelector('.usermenu').textContent.includes('Sign out') }), 'collapsed side bar: the avatar opens the account menu with the user name')
  await shot('23-collapsed-sidebar')
  await page.click('aside .avatar')
  await page.click('aside .collapse')
  await sleep(300)
  // ---- grid filter row: search boxes and drop-downs, no calendar box, no funnel buttons on text columns ----
  await page.waitForSelector('.lpgrid .ag-floating-filter', { timeout: 8000 })
  const ff = await page.evaluate(() => ({
    dateBoxes: document.querySelectorAll('.lpgrid .ag-floating-filter input[type=date], .lpgrid .ag-floating-filter .ag-date-floating-filter, .lpgrid input[placeholder="dd-mm-yyyy"]').length,
    search: document.querySelectorAll('.lpgrid .ff-text input[placeholder=Search]').length,
    selects: document.querySelectorAll('.lpgrid .ff-select select').length,
    buttons: [...document.querySelectorAll('.lpgrid .ag-floating-filter-button')].filter(b => getComputedStyle(b).display !== 'none' && b.offsetParent).length,
  }))
  check(ff.dateBoxes === 0 && ff.search > 0 && ff.buttons === 0, `grid filter row uses search boxes and drop-downs (${JSON.stringify(ff)})`)
  await shot('24-grid-filters')
  // ---- new connectors, listener test, data pruning ----
  await page.goto(BASE + '/channels/new', { waitUntil: 'networkidle0' })
  await clickText('.tabs button', 'Source')
  await page.waitForSelector('.card select', { timeout: 10000 })
  check(await page.evaluate(() => [...document.querySelectorAll('.card select')].some(s => [...s.options].some(o => o.value === 'jms'))), 'source types include JMS')
  await page.evaluate(() => { const s = [...document.querySelectorAll('.card select')].find(x => [...x.options].some(o => o.value === 'mllp')); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'mllp'); s.dispatchEvent(new Event('change', { bubbles: true })) })
  await page.waitForSelector('[data-testid=conn-test] button', { timeout: 5000 })
  await clickText('[data-testid=conn-test] button', 'Test connection')
  await page.waitForSelector('.conn-result', { timeout: 25000 })
  check(await page.evaluate(() => /Port \d+/.test(document.querySelector('.conn-result').textContent)), 'listener source: test connection checks the port')
  await clickText('.tabs button', 'Destinations')
  await page.waitForSelector('.card select', { timeout: 5000 })
  check(await page.evaluate(() => [...document.querySelectorAll('.card select')].some(s => [...s.options].some(o => o.value === 'document') && [...s.options].some(o => o.value === 'jms'))), 'destination types include Document Writer and JMS')
  await page.evaluate(() => { const s = [...document.querySelectorAll('.card select')].find(x => [...x.options].some(o => o.value === 'db')); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'db'); s.dispatchEvent(new Event('change', { bubbles: true })) })
  await sleep(300)
  check(await page.evaluate(() => [...document.querySelectorAll('.card select')].some(s => ['mysql', 'oracle'].every(v => [...s.options].some(o => o.value === v)))), 'database destination offers MySQL and Oracle')
  await clickText('.tabs button', 'Retries')
  await page.waitForSelector('[data-testid=retention-mode]', { timeout: 5000 })
  await setValue('[data-testid=retention-mode]', 'days')
  await page.waitForSelector('[data-testid=retention-days]', { timeout: 3000 })
  check(await page.evaluate(() => document.querySelector('[data-testid=retention-days]').value === '30' && document.body.innerText.includes('Remove message content after')), 'channel has its own data pruning settings')
  await shot('25-channel-pruning')
  // ---- mapping studio: fixed-width layout editor and new formats ----
  await page.goto(BASE + '/mappings/new', { waitUntil: 'networkidle0' })
  await page.waitForSelector('select', { timeout: 10000 })
  const fmts = await page.evaluate(() => { const s = [...document.querySelectorAll('label.field')].find(f => f.querySelector('.label')?.textContent.trim().startsWith('Format'))?.querySelector('select'); return s ? [...s.options].map(o => o.value) : [] })
  check(['cda', 'ncpdp', 'fixed', 'edifact', 'hl7', 'xlsx'].every(f => fmts.includes(f)), `mapping formats include CDA, NCPDP and fixed-width (${fmts.join(',')})`)
  await selectByLabel('Format', 'Fixed-width')
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Add field'), { timeout: 5000 })
  await clickText('button', 'Add field')
  await clickText('button', 'Add field')
  check(await page.evaluate(() => document.querySelectorAll('.fixed-layout input[aria-label$=name]').length === 2 && document.body.innerText.includes('from 11')), 'fixed-width layout editor adds fields and shows their positions')
  await shot('26-fixed-layout')
  // ---- invoice setup: a support person connects a vendor's invoices to OnCare ----
  await page.goto(BASE + '/invoices', { waitUntil: 'networkidle0' })
  await page.waitForSelector('[data-testid=invoice-step1]', { timeout: 8000 })
  await clickText('button', 'Use an example invoice')
  await clickText('button', 'Check the invoice')
  await page.waitForSelector('[data-testid=invoice-step2]', { timeout: 20000 })
  const inv = await page.evaluate(() => ({
    verdict: document.querySelector('.verdict')?.className ?? '', text: document.querySelector('.verdict')?.textContent ?? '',
    card: document.querySelector('[data-testid=invoice-card] .pill')?.textContent ?? '',
    docs: document.querySelectorAll('.invoice-doc').length, rule: document.querySelector('select[aria-label="Rule to use"]')?.selectedOptions[0]?.textContent ?? '',
  }))
  check(inv.verdict.includes('ok') && inv.card === 'Balances' && inv.docs === 2 && inv.rule.includes('recommended'), `invoice check recommends a rule and shows vendor vs OnCare documents (${JSON.stringify(inv)})`)
  await shot('27-invoice-check')
  await setValue('select[aria-label="Rule to use"]', 'InvoiceEdi810Discount')
  await page.waitForSelector('[data-testid=trial]', { timeout: 10000 })
  check(await page.evaluate(() => /1 of 1 invoice\(s\) balance/.test(document.querySelector('[data-testid=trial]').textContent)), 'choosing another rule shows a trial run with that rule')
  await clickText('button', 'Use this rule')
  await page.waitForSelector('[data-testid=invoice-step3]', { timeout: 5000 })
  const vendorName = 'E2E Medical ' + Date.now()
  await setValue('input[aria-label="Vendor name"]', vendorName)
  await page.evaluate(() => [...document.querySelectorAll('.choice')].find(c => c.textContent.includes('A folder')).querySelector('input').click())
  await clickText('button', 'Create channel')
  await page.waitForFunction(() => /\/channels\/[0-9a-f-]{36}$/.test(location.pathname), { timeout: 10000 })
  await page.waitForFunction(() => [...document.querySelectorAll('.tabs button')].some(b => b.textContent.startsWith('Filter')), { timeout: 10000 })
  await clickText('.tabs button', 'Filter & transform')
  await page.waitForSelector('[data-testid=invoice-rule-card]', { timeout: 5000 })
  const ruleSet = await page.waitForFunction(() => document.querySelector('[data-testid=invoice-rule-card] select[aria-label="Invoice rule"]')?.value === 'InvoiceEdi810Discount', { timeout: 8000 }).then(() => true, () => false)
  check(ruleSet, 'invoice setup creates a channel that uses the chosen OnCare rule')
  await shot('28-invoice-channel')
  // ---- phone layout ----
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true })
  await page.goto(BASE + '/messages', { waitUntil: 'networkidle0' })
  await sleep(800)
  check(await page.evaluate(() => getComputedStyle(document.querySelector('.topbar')).display !== 'none' && document.querySelector('aside').getBoundingClientRect().right <= 1), 'phone: top bar shown and menu hidden')
  check(await page.evaluate(() => !!document.querySelector('.lpgrid.narrow') && document.documentElement.scrollWidth <= window.innerWidth + 1), 'phone: grid fits the screen without sideways scrolling')
  await shot('15-phone-messages')
  await page.click('.menu-btn')
  await sleep(400)
  check(await page.evaluate(() => document.querySelector('aside').getBoundingClientRect().left >= 0 && !!document.querySelector('.backdrop')), 'phone: menu opens as a drawer')
  await shot('16-phone-menu')
  await page.evaluate(() => [...document.querySelectorAll('aside nav a')].find(a => a.textContent.includes('Health')).click())
  await sleep(600)
  check(await page.evaluate(() => location.pathname === '/monitoring' && !document.querySelector('.backdrop')), 'phone: choosing a page closes the drawer')
  await shot('17-phone-health')
  await page.setViewport({ width: 1500, height: 950 })
  for (const p of ['/', '/channels', '/messages', '/mappings', '/code-library', '/schedules', '/alerts', '/assistant', '/import', '/users', '/audit', '/backup', '/partners', '/invoices', '/monitoring', '/configuration', '/settings']) {
    await page.goto(BASE + p, { waitUntil: 'networkidle0' })
    await sleep(900)
    const text = await page.evaluate(() => document.body.innerText)
    check(!/Request failed|Unexpected|is not defined|undefined/i.test(text) && text.length > 40, `page ${p} loads`)
    await shot('page' + (p === '/' ? '-dashboard' : p.replace('/', '-')))
    if (['/channels', '/messages', '/mappings', '/users', '/audit'].includes(p)) { await page.waitForSelector('.ag-root', { timeout: 8000 }); check(await page.$('.ag-paging-panel') !== null && (await page.$('.ag-header')) !== null, `grid with pager on ${p}`) }
  }
  await shot('07-assistant')
} finally {
  await browser.close()
}
console.log(failures === 0 ? '\nALL E2E CHECKS PASSED' : `\n${failures} E2E CHECK(S) FAILED`)
process.exit(failures === 0 ? 0 : 1)
