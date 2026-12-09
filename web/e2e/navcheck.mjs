// Quick check that the side menu has no stray characters.
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
const BASE = 'http://localhost:5229'
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(p => fs.existsSync(p))
let token
for (const p of ['E2e!Strong#Pass99', 'Acme!Strong#Pass1']) {
  const r = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@acme.local', password: p }) })
  if (r.ok) { token = (await r.json()).token; break }
}
const b = await puppeteer.launch({ executablePath: EDGE, headless: true })
const page = await b.newPage()
await page.goto(BASE + '/login-bootstrap', { waitUntil: 'domcontentloaded' })
await page.evaluate(t => localStorage.setItem('nb.token', t), token)
await page.goto(BASE + '/', { waitUntil: 'networkidle0' })
const nav = await page.$eval('nav', n => n.innerText)
console.log(nav.includes('`n') ? 'FAIL: stray `n in the menu' : 'PASS: menu is clean')
console.log(nav.split('\n').filter(l => /Environments|API tokens|Security|Import from Mirth/.test(l)).join(' | '))
await b.close()
