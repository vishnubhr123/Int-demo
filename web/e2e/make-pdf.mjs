// Turns a Markdown document into a PDF with Edge. Usage: node make-pdf.mjs ../../docs/NEXBRIDGE_GUIDE.md ../../docs/NexBridge-Guide.pdf
import fs from 'node:fs'
import path from 'node:path'
import { marked } from 'marked'
import puppeteer from 'puppeteer-core'

const [src, out] = process.argv.slice(2)
const md = fs.readFileSync(src, 'utf8')
const EDGE = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'].find(p => fs.existsSync(p))
// pictures next to the document (images/x.jpg) are embedded, so the PDF needs nothing else
const body = marked.parse(md).replace(/<img src="([^"]+)"/g, (m, src) => {
  if (/^(data:|https?:)/.test(src)) return m
  const file = path.resolve(path.dirname(src0()), src)
  if (!fs.existsSync(file)) { console.log('missing picture', src); return m }
  const type = file.endsWith('.png') ? 'image/png' : 'image/jpeg'
  return `<img src="data:${type};base64,${fs.readFileSync(file).toString('base64')}"`
})
function src0() { return src }
// table of contents from the numbered sections
const toc = [...md.matchAll(/^## (.+)$/gm)].map(m => `<li>${m[1].replace(/`/g, '')}</li>`).join('')
const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
const html = `<!doctype html><html><head><meta charset="utf-8"><title>NexBridge product overview</title><style>
  @page { size: A4; margin: 18mm 16mm 18mm 16mm; }
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #1f2937; font-size: 10.5pt; line-height: 1.45; }
  .cover { height: 245mm; display: flex; flex-direction: column; justify-content: center; page-break-after: always; border-left: 10px solid #0b2e4f; padding-left: 18mm; }
  .cover .logo { width: 64px; height: 64px; border-radius: 12px; background: #0b2e4f; color: #fff; font-weight: 800; font-size: 26px; display: flex; align-items: center; justify-content: center; margin-bottom: 18px; }
  .cover h1 { font-size: 34pt; color: #005390; margin: 0; border: 0; }
  .cover .sub { font-size: 15pt; color: #4b5563; margin-top: 8px; }
  .cover .bar { width: 90px; height: 5px; background: #f28c28; margin: 22px 0; border-radius: 3px; }
  .cover .meta { color: #6b7280; font-size: 10pt; }
  h1 { color: #005390; font-size: 20pt; border-bottom: 3px solid #f28c28; padding-bottom: 4px; margin-top: 0; }
  h2 { color: #0b2e4f; font-size: 15pt; margin-top: 22px; page-break-before: always; border-bottom: 1px solid #d1d5db; padding-bottom: 3px; }
  h2:first-of-type { page-break-before: avoid; }
  h3 { color: #005390; font-size: 12pt; margin: 16px 0 6px; page-break-after: avoid; }
  table { border-collapse: collapse; width: 100%; margin: 8px 0 12px; font-size: 9.5pt; page-break-inside: auto; }
  tr { page-break-inside: avoid; }
  th { background: #0b2e4f; color: #fff; text-align: left; padding: 5px 7px; font-weight: 600; }
  td { border-bottom: 1px solid #e5e7eb; padding: 4px 7px; vertical-align: top; }
  tr:nth-child(even) td { background: #f6f8fb; }
  code { background: #eef2f7; padding: 1px 4px; border-radius: 3px; font-family: Consolas, monospace; font-size: 9pt; }
  pre { background: #0b2e4f; color: #e5edf5; padding: 10px 12px; border-radius: 6px; font-size: 8.5pt; line-height: 1.35; page-break-inside: avoid; white-space: pre; }
  pre code { background: none; color: inherit; padding: 0; }
  ul { padding-left: 18px; } li { margin: 2px 0; }
  hr { display: none; }
  .toc { page-break-after: always; }
  .toc h2 { page-break-before: avoid; }
  .toc ol { list-style: none; padding: 0; margin: 14px 0 0; font-size: 11.5pt; }
  .toc li { padding: 7px 0; border-bottom: 1px solid #e5e7eb; color: #0b2e4f; }
  .lead { font-size: 11.5pt; color: #374151; }
  h2.first { page-break-before: avoid; }
  a { color: #005390; text-decoration: none; }
  img { display: block; max-width: 100%; max-height: 225mm; margin: 6px auto 12px; border: 1px solid #d1d5db; border-radius: 6px; box-shadow: 0 1px 3px rgba(0,0,0,.08); page-break-inside: avoid; }
  p:has(> img) { page-break-inside: avoid; margin: 0; }
</style></head><body>
<div class="cover"><div class="logo">NB</div><h1>NexBridge</h1><div class="sub">Product overview</div><div class="bar"></div>
<div class="meta">Integration engine and no-code mapping platform<br>for healthcare and healthcare logistics<br><br>${date}</div></div>
<div class="toc"><h2>Contents</h2><ol>${toc}</ol></div>
${body.replace(/^<h1>.*?<\/h1>/s, '').replace(/<p>/, '<p class="lead">').replace(/<h2/, '<h2 class="first"')}
</body></html>`
const browser = await puppeteer.launch({ executablePath: EDGE, headless: true })
const page = await browser.newPage()
await page.setContent(html, { waitUntil: 'load' })
if (process.env.SHOT) { await page.setViewport({ width: 794, height: 1123 }); await page.screenshot({ path: process.env.SHOT, fullPage: false, clip: { x: 0, y: 1123, width: 794, height: 1123 } }) }
// SHOTS=<folder>: pictures of the first pages for a visual check
if (process.env.SHOTS) {
  fs.mkdirSync(process.env.SHOTS, { recursive: true })
  await page.emulateMediaType('print')
  await page.setViewport({ width: 794, height: 1123 })
  for (let i = 0; i < 4; i++) await page.screenshot({ path: path.join(process.env.SHOTS, `page-${i + 1}.png`), clip: { x: 0, y: i * 1123, width: 794, height: 1123 } })
  // and the start of chosen sections (SHOT_SECTIONS=13,16)
  for (const n of (process.env.SHOT_SECTIONS ?? '').split(',').filter(Boolean)) {
    const y = await page.evaluate(k => { const h = [...document.querySelectorAll('h2')].find(e => e.textContent.startsWith(k + '.')); return h ? h.getBoundingClientRect().top + window.scrollY : -1 }, n)
    if (y >= 0) await page.screenshot({ path: path.join(process.env.SHOTS, `section-${n}.png`), clip: { x: 0, y, width: 794, height: 1123 } })
  }
}
await page.pdf({
  path: out, format: 'A4', printBackground: true, displayHeaderFooter: true,
  headerTemplate: '<div></div>',
  footerTemplate: '<div style="font-family:Segoe UI,Arial;font-size:8pt;color:#6b7280;width:100%;padding:0 16mm;display:flex;justify-content:space-between"><span>NexBridge product overview</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>',
  margin: { top: '18mm', bottom: '18mm', left: '16mm', right: '16mm' },
})
await browser.close()
console.log('PDF written:', path.resolve(out), fs.statSync(out).size, 'bytes')
