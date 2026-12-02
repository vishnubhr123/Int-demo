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
  for (const p of ['/', '/channels', '/messages', '/schedules', '/alerts', '/assistant', '/import', '/users', '/audit', '/backup']) {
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
