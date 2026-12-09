// Shadow comparison: what NexBridge would have sent (captured in shadow mode under <tenant folder>/_shadow/<channel>/<destination>/)
// against what the old system (for example Mirth) really sent, file by file (same file name). Writes a Markdown report.
//   node compare.mjs <nexbridge capture folder> <old system output folder> [report.md] [--ignore <regex>]...
// Differences that are expected (dates, times, control numbers) can be ignored with --ignore; X12 envelope dates and
// control numbers (ISA09, ISA10, ISA13, GS04, GS05, GS06, ST02, SE02, GE02, IEA02) are ignored by default (--strict keeps them).
import fs from 'node:fs'
import path from 'node:path'
const args = process.argv.slice(2)
const ignores = []
const pos = []
for (let i = 0; i < args.length; i++) { if (args[i] === '--ignore') ignores.push(new RegExp(args[++i], 'g')); else pos.push(args[i]) }
const strict = args.includes('--strict')
const [ours, theirs, out = 'shadow-report.md'] = pos.filter(p => p !== '--strict')
if (!ours || !theirs) { console.log('Usage: node compare.mjs <capture folder> <old system folder> [report.md]'); process.exit(2) }

const files = dir => fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true }).filter(f => fs.statSync(path.join(dir, f)).isFile()).map(f => String(f)) : []
function x12Mask(t) {
  const isa = t.indexOf('ISA')
  if (isa < 0 || t.length < isa + 106) return t
  const el = t[isa + 3], seg = t[isa + 105]
  return t.split(seg).map(s => {
    const p = s.trim().split(el)
    const blank = i => { if (p.length > i) p[i] = '#' }
    switch (p[0]) {
      case 'ISA': [9, 10, 13].forEach(blank); break
      case 'GS': [4, 5, 6].forEach(blank); break
      case 'ST': case 'SE': case 'GE': case 'IEA': blank(2); break
    }
    return p.join(el)
  }).join(seg)
}
function normalise(t) {
  let s = t.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').map(l => l.trimEnd()).join('\n').trim()
  if (!strict) s = x12Mask(s)
  for (const r of ignores) s = s.replace(r, '#')
  return s
}
function firstDiff(a, b) {
  const n = Math.min(a.length, b.length)
  let i = 0; while (i < n && a[i] === b[i]) i++
  const line = a.slice(0, i).split('\n').length
  return `line ${line}, character ${i - a.lastIndexOf('\n', i - 1)}: ours "${a.slice(Math.max(0, i - 15), i + 25)}" / theirs "${b.slice(Math.max(0, i - 15), i + 25)}"`
}

const byName = list => new Map(list.map(f => [path.basename(f), f]))
const a = byName(files(ours)), b = byName(files(theirs))
const rows = [], counts = { same: 0, different: 0, onlyOurs: 0, onlyTheirs: 0 }
for (const name of [...new Set([...a.keys(), ...b.keys()])].sort()) {
  if (!b.has(name)) { counts.onlyOurs++; rows.push([name, 'only NexBridge', '']); continue }
  if (!a.has(name)) { counts.onlyTheirs++; rows.push([name, 'only the old system', '']); continue }
  const x = normalise(fs.readFileSync(path.join(ours, a.get(name)), 'utf8')), y = normalise(fs.readFileSync(path.join(theirs, b.get(name)), 'utf8'))
  if (x === y) counts.same++
  else { counts.different++; rows.push([name, 'different', firstDiff(x, y)]) }
}
const total = counts.same + counts.different + counts.onlyOurs + counts.onlyTheirs
const md = [
  '# Shadow comparison', '',
  `NexBridge capture: ${ours}`, `Old system output: ${theirs}`, '',
  `| Files | Same | Different | Only NexBridge | Only the old system |`, '|---|---|---|---|---|',
  `| ${total} | ${counts.same} | ${counts.different} | ${counts.onlyOurs} | ${counts.onlyTheirs} |`, '',
  strict ? 'Compared exactly (line endings and trailing spaces aside).' : 'X12 envelope dates, times and control numbers are ignored (--strict compares them).', '',
  ...(rows.length ? ['| File | Result | First difference |', '|---|---|---|', ...rows.map(r => `| ${r[0]} | ${r[1]} | ${r[2].replace(/\|/g, '/')} |`)] : ['Every file is the same.']),
]
fs.writeFileSync(out, md.join('\n') + '\n')
console.log(`${counts.same}/${total} the same; report: ${out}`)
process.exit(counts.different + counts.onlyOurs + counts.onlyTheirs === 0 ? 0 : 1)
