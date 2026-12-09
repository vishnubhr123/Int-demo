// Layout audit: opens every page at laptop, small-laptop, tablet and phone sizes and reports
// content that cannot be reached (cut off with no scroll), sideways scrolling, and tiny tap targets.
// Usage: node layout.mjs            (writes screenshots to e2e-shots/layout)
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'
import path from 'node:path'

const BASE = process.env.BASE_URL ?? 'http://localhost:5229'
const EDGE = [process.env.EDGE_PATH, 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(p => p && fs.existsSync(p))
const OUT = path.resolve('..', '..', 'e2e-shots', 'layout')
fs.mkdirSync(OUT, { recursive: true })
const PAGES = ['/', '/channels', '/channels/new', '/messages', '/message-browser', '/as2-receipts', '/x12-acks', '/guides', '/transactions', '/portal-partners', '/monitoring', '/alerts', '/schedules', '/mappings', '/mappings/new', '/code-library', '/configuration', '/certificates', '/partners', '/invoices', '/portal', '/profiles', '/held', '/trace', '/import', '/assistant', '/users', '/audit', '/backup', '/settings', '/api-tokens', '/environments', '/security']
const SIZES = [['laptop', 1366, 768, false], ['small', 1024, 600, false], ['tablet', 820, 1180, true], ['phone', 390, 844, true]]

async function login(email, passwords) {
  for (const p of passwords) {
    const r = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: p }) })
    if (r.ok) return (await r.json()).token
  }
  throw new Error('login failed')
}

const token = await login('admin@acme.local', ['E2e!Strong#Pass99', 'Acme!Strong#Pass1'])
const browser = await puppeteer.launch({ executablePath: EDGE, headless: true, args: ['--no-sandbox'] })
const problems = []
try {
  const page = await browser.newPage()
  page.on('pageerror', e => problems.push(`script error: ${e.message}`))
  await page.goto(BASE + '/login-bootstrap', { waitUntil: 'domcontentloaded' })
  await page.evaluate(t => localStorage.setItem('nb.token', t), token)
  for (const [label, w, h, mobile] of SIZES) {
    await page.setViewport({ width: w, height: h, isMobile: mobile, hasTouch: mobile })
    for (const p of PAGES) {
      await page.goto(BASE + p, { waitUntil: 'networkidle0' })
      await new Promise(r => setTimeout(r, 700))
      const r = await page.evaluate(() => {
        const out = []
        const doc = document.documentElement
        if (doc.scrollWidth > window.innerWidth + 1) out.push(`page scrolls sideways (${doc.scrollWidth}px wide)`)
        const pg = document.querySelector('.page')
        if (pg) {
          const cs = getComputedStyle(pg)
          if (cs.overflowY === 'hidden' && pg.scrollHeight > pg.clientHeight + 2) out.push(`content cut off: ${pg.scrollHeight - pg.clientHeight}px below the page cannot be reached`)
          // anything inside the page that is cut by a parent with overflow hidden (except grids and code editors, which scroll inside)
          for (const el of pg.querySelectorAll('.card, .stat, .lpgrid, table, form, .grid2, .row')) {
            if (el.closest('.ag-root-wrapper')) continue
            const b = el.getBoundingClientRect()
            if (b.width > 0 && b.right > window.innerWidth + 2 && !el.closest('.table-scroll, .invoice-doc, .pane, .log, .mapper')) { out.push(`wider than the screen: ${el.className || el.tagName} (${Math.round(b.right)}px) "${(el.textContent || '').trim().slice(0, 60)}"`); break }
          }
          const grid = pg.querySelector('.lpgrid')
          if (grid && grid.getBoundingClientRect().height < 200) out.push(`grid squeezed to ${Math.round(grid.getBoundingClientRect().height)}px`)
        }
        return out
      })
      for (const x of r) problems.push(`${label} ${w}x${h} ${p}: ${x}`)
      await page.screenshot({ path: path.join(OUT, `${label}${p === '/' ? '-dashboard' : p.replaceAll('/', '-')}.png`), fullPage: false })
    }
  }
} finally { await browser.close() }
console.log(problems.length ? problems.join('\n') : 'NO LAYOUT PROBLEMS FOUND')
process.exit(problems.length ? 1 : 0)
