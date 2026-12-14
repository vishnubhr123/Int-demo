// Pictures of every menu for the product guide. Run against a throwaway database (it changes the demo admin password there):
//   BASE_URL=http://localhost:5230 DATA_ROOT=E:\INT\scratch\docsdata node shots.mjs
// Sets up a sample document router with made-up files first, so the pages have something to show. Writes docs/images/*.jpg.
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import path from 'node:path'
const BASE = process.env.BASE_URL ?? 'http://localhost:5230'
const DATA_ROOT = process.env.DATA_ROOT
const OUT = path.resolve('..', '..', 'docs', 'images')
const EDGE = [process.env.EDGE_PATH, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(p => p && fs.existsSync(p))
const NEWPW = process.env.SHOTS_PASSWORD ?? 'Docs!Shot#Pass2026'
const sleep = ms => new Promise(r => setTimeout(r, ms))
if (BASE.endsWith(':5229') && !process.env.FORCE) { console.log('Refusing to run against the main server (5229). Use a throwaway database.'); process.exit(1) }
fs.mkdirSync(OUT, { recursive: true })

async function login(email) {
  for (const p of [NEWPW, 'ChangeMe!12345']) {
    const r = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: p }) })
    if (!r.ok) continue
    const b = await r.json()
    if (p !== NEWPW) {
      const c = await fetch(`${BASE}/api/auth/change-password`, { method: 'POST', headers: { Authorization: `Bearer ${b.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ currentPassword: p, newPassword: NEWPW }) })
      if (!c.ok) throw new Error('password change failed: ' + await c.text())
      return login(email)
    }
    return b.token
  }
  throw new Error('login failed for ' + email)
}
const token = await login('admin@acme.local')
const call = async (method, url, body, t = token) => {
  const r = await fetch(BASE + url, { method, headers: { Authorization: `Bearer ${t}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const text = await r.text()
  return { status: r.status, body: text ? JSON.parse(text) : null }
}
const me = (await call('GET', '/api/auth/me')).body
const tenantDir = path.join(DATA_ROOT ?? '', String(me.tenantId ?? me.user?.tenantId ?? '').replace(/-/g, ''))

// ---- sample data: a document router and a few made-up files
const isa = (el, s, r, ctl, seg = '~') => ['ISA', '00', ' '.repeat(10), '00', ' '.repeat(10), 'ZZ', s.padEnd(15), 'ZZ', r.padEnd(15), '261117', '0306', 'U', '00401', String(ctl).padStart(9, '0'), '0', 'P', '>'].join(el) + seg
const inv = (s, ctl) => isa('*', s, 'DEMOBUYERID', ctl) + `GS*IN*${s}*DEMOBUYERID*20261117*0306*${ctl}*X*004010~ST*810*0001~BIG*20261116*B${ctl}*20261116*PO${ctl}~N1*ST*Sunrise Care Center*91*100200~IT1*1*2*EA*16.50**VN*683~TDS*3300~CTT*1~SE*7*0001~GE*1*${ctl}~IEA*1*${String(ctl).padStart(9, '0')}~`
const ack = (s, ctl) => isa('*', s, 'DEMOBUYERID', ctl) + `GS*PR*${s}*DEMOBUYERID*20261117*0306*${ctl}*X*004010~ST*855*0001~BAK*00*AC*PO${ctl}*20261116~PO1*1*2*EA*16.50**VN*683~ACK*IA*2*EA~CTT*1~SE*6*0001~GE*1*${ctl}~IEA*1*${String(ctl).padStart(9, '0')}~`
const asn = (s, ctl) => isa('*', s, 'DEMOBUYERID', ctl) + `GS*SH*${s}*DEMOBUYERID*20261117*0306*${ctl}*X*004010~ST*856*0001~BSN*00*SH${ctl}*20261117*0306~HL*1**S~TD5****M~HL*2*1*I~LIN**VN*683~SN1**2*EA~CTT*2~SE*9*0001~GE*1*${ctl}~IEA*1*${String(ctl).padStart(9, '0')}~`
const routers = (await call('GET', '/api/router')).body ?? []
if (!routers.some(r => r.name === 'Supply chain')) {
  const made = await call('POST', '/api/router', { deploy: true, router: {
    name: 'Supply chain', format: 'json', acknowledge: true,
    routes: [{ key: 'x12:810', label: '810 Invoice' }, { key: 'x12:855', label: '855 PO Acknowledgment' }, { key: 'x12:856', label: '856 Ship Notice', format: 'xml' }],
    vendors: [
      { name: 'Acme Supply', ids: ['5550001234'], delivery: { type: 'file', settings: { directory: 'router/supply-chain/vendors/acme-supply' } } },
      { name: 'Northwind Medical', ids: ['NORTHWINDMED'], delivery: { type: 'file', settings: { directory: 'router/supply-chain/vendors/northwind' } } }],
  } })
  console.log('router', made.status, JSON.stringify(made.body).slice(0, 300))
  if (DATA_ROOT) {
    const inbox = path.join(tenantDir, 'router', 'supply-chain', 'in')
    fs.mkdirSync(inbox, { recursive: true })
    fs.writeFileSync(path.join(inbox, 'inv-1.edi'), inv('5550001234', 35320))
    fs.writeFileSync(path.join(inbox, 'inv-2.edi'), inv('NORTHWINDMED', 35321))
    fs.writeFileSync(path.join(inbox, 'ack-1.edi'), ack('5550001234', 41001))
    fs.writeFileSync(path.join(inbox, 'asn-1.edi'), asn('NORTHWINDMED', 52001))
    fs.writeFileSync(path.join(inbox, 'notes.txt'), 'not a business document')
    await sleep(12000)
  }
  await call('POST', '/api/configuration', { key: 'Vendor.AcmeSupply.Folder', value: 'router/supply-chain/vendors/acme-supply', secret: false, description: 'Delivery folder' })
}
// a channel with a few failing files, so the monitor and the Copilot have something to report
const chans = (await call('GET', '/api/channels')).body ?? []
if (!chans.some(c => c.name === 'Pharmacy invoices feed') && DATA_ROOT) {
  const ch = await call('POST', '/api/channels', { name: 'Pharmacy invoices feed', description: 'Sample channel for the guide', config: {
    source: { type: 'file', settings: { directory: 'pharmacy2/in', pattern: '*', pollSeconds: '2' } },
    transformer: { language: 'javascript', code: "if (/BIG\\*\\d{8}\\*\\*/.test(msg)) throw new Error('BIG02 (invoice number) is empty'); return msg;" },
    destinations: [{ name: 'ERP', type: 'file', settings: { directory: 'pharmacy2/out' } }] } })
  await call('POST', `/api/channels/${ch.body.id}/deploy`)
  const dir = path.join(tenantDir, 'pharmacy2', 'in'); fs.mkdirSync(dir, { recursive: true })
  for (let i = 1; i <= 4; i++) fs.writeFileSync(path.join(dir, `inv-${i}.edi`), inv('5550001234', 60000 + i).replace(/BIG\*20261116\*B\d+/, i <= 3 ? 'BIG*20261116*' : '$&'))
  await sleep(10000)
}
// a made-up interface inventory (never a real one) for the Interface inventory pictures
const invNow = (await call('GET', '/api/inventory')).body
const demoInventory = path.resolve('..', '..', 'scratch', 'demo-inventory.xlsx')
if (invNow?.summary?.interfaces === 0 && fs.existsSync(demoInventory)) {
  const form = new FormData()
  form.append('files', new Blob([fs.readFileSync(demoInventory)]), 'demo-inventory.xlsx')
  const r = await fetch(BASE + '/api/inventory/import', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form })
  console.log('inventory', r.status)
}
const list = (await call('GET', '/api/router')).body ?? []
const intake = list.find(r => r.name === 'Supply chain')?.channels.find(c => c.role === 'intake')

// ---- pictures
const PAGES = [
  ['dashboard', '/'], ['copilot', '/copilot'], ['channels', '/channels'], ['channel-editor', intake ? `/channels/${intake.id}` : '/channels'], ['router', '/router'],
  ['messages', '/messages'], ['message-browser', '/message-browser'], ['as2-receipts', '/as2-receipts'], ['transactions', '/transactions'],
  ['partner-portal', '/portal-partners'], ['x12-acks', '/x12-acks'], ['guides', '/guides'], ['health', '/monitoring'], ['alerts', '/alerts'],
  ['schedules', '/schedules'], ['flows', '/portal'], ['held', '/held'], ['trace', '/trace'], ['profiles', '/profiles'], ['invoices', '/invoices'],
  ['mappings', '/mappings'], ['code-library', '/code-library'], ['inventory', '/inventory'], ['configuration', '/configuration'], ['certificates', '/certificates'],
  ['partners', '/partners'], ['import', '/import'], ['environments', '/environments'], ['api-tokens', '/api-tokens'], ['security', '/security'],
  ['assistant', '/assistant'], ['users', '/users'], ['audit', '/audit'], ['backup', '/backup'], ['settings', '/settings'],
]
const browser = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ['--no-sandbox'], defaultViewport: { width: 1366, height: 800 } })
const errors = []
async function open(t, url) {
  const page = await browser.newPage()
  page.on('pageerror', e => errors.push(url + ': ' + e.message))
  await page.goto(BASE + '/login-bootstrap', { waitUntil: 'domcontentloaded' })
  await page.evaluate(v => localStorage.setItem('nb.token', v), t)
  await page.goto(BASE + url, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {})
  await sleep(1500)
  return page
}
async function shot(page, name) { await page.screenshot({ path: path.join(OUT, `menu-${name}.jpg`), type: 'jpeg', quality: 72 }); console.log('shot', name) }
try {
  for (const [name, url] of PAGES) { const p = await open(token, url); await shot(p, name); await p.close() }

  // the router page: a new router previewed under a fresh name, and a checked file (element pictures, the page scrolls inside its panel)
  const p = await open(token, '/router')
  await p.setViewport({ width: 1366, height: 2600 })
  await sleep(500)
  const setVal = (sel, v, proto) => p.$eval(sel, (el, a) => { const set = Object.getOwnPropertyDescriptor(window[a.proto].prototype, 'value').set; set.call(el, a.v); el.dispatchEvent(new Event('input', { bubbles: true })) }, { v, proto })
  await setVal('[data-testid="router-name"]', 'Pharmacy orders', 'HTMLInputElement')
  await p.click('[data-testid="router-preview"]')
  await p.waitForSelector('[data-testid="router-plan"] table', { timeout: 10000 }).catch(() => {})
  await sleep(800)
  const form = await p.$('[data-testid="router-form"]')
  if (form) { await form.screenshot({ path: path.join(OUT, 'menu-router-new.jpg'), type: 'jpeg', quality: 72 }); console.log('shot router-new') }
  await setVal('textarea[aria-label="File content"]', inv('5550001234', 35320), 'HTMLTextAreaElement')
  await p.click('[data-testid="router-check"]')
  await p.waitForSelector('[data-testid="router-result"]', { timeout: 10000 }).catch(() => {})
  await sleep(800)
  const tryCard = await p.$('[data-testid="router-try"]')
  if (tryCard) { await tryCard.screenshot({ path: path.join(OUT, 'menu-router-try.jpg'), type: 'jpeg', quality: 72 }); console.log('shot router-try') }
  await p.close()

  // the Copilot answering two questions
  const cp = await open(token, '/copilot')
  await cp.evaluate(() => sessionStorage.removeItem('nb.copilot'))
  await cp.reload({ waitUntil: 'networkidle2' }).catch(() => {})
  for (const question of ['What is wrong right now?', 'Create a router for 850 and 860 as json named Pharmacy orders, vendor Northwind id NORTHWINDMED']) {
    await cp.type('input[aria-label="Ask Copilot"]', question)
    await cp.click('[data-testid="copilot-send"]')
    await sleep(2500)
  }
  await cp.setViewport({ width: 1366, height: 1100 })
  await sleep(500)
  await cp.screenshot({ path: path.join(OUT, 'menu-copilot-chat.jpg'), type: 'jpeg', quality: 72 }); console.log('shot copilot-chat')
  await cp.close()

  // an interface opened in the inventory
  const iv = await open(token, '/inventory')
  await iv.setViewport({ width: 1366, height: 1400 })
  await iv.evaluate(() => [...document.querySelectorAll('[data-testid="inventory-table"] tbody tr')].find(r => r.textContent.includes('EDI_Inbound_ACMESUPPLY'))?.click())
  await iv.waitForSelector('[data-testid="inventory-detail"] p', { timeout: 10000 }).catch(() => {})
  await sleep(800)
  const det = await iv.$('[data-testid="inventory-detail"]')
  if (det) { await det.screenshot({ path: path.join(OUT, 'menu-inventory-detail.jpg'), type: 'jpeg', quality: 72 }); console.log('shot inventory-detail') }
  await iv.close()

  // the account menu
  const a = await open(token, '/')
  await a.click('button[aria-label="Account menu"]').catch(() => {})
  await sleep(600)
  await shot(a, 'account')
  await a.close()

  // tenants: platform administrators only
  try { const st = await login('super@nexbridge.local'); const s = await open(st, '/tenants'); await shot(s, 'tenants'); await s.close() } catch (e) { console.log('tenants skipped:', e.message) }
} finally { await browser.close() }
if (errors.length) { console.log('PAGE ERRORS'); for (const e of errors) console.log(' ', e) }
console.log('done', fs.readdirSync(OUT).length, 'pictures in', OUT)
