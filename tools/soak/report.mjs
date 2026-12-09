// Turns results.json from soak.mjs into a Markdown report with pass/fail against the targets.
//   node report.mjs results.json [report.md]
import fs from 'node:fs'
const [file = 'results.json', outFile = 'soak-report.md'] = process.argv.slice(2)
const r = JSON.parse(fs.readFileSync(file, 'utf8'))
const targets = [
  ['No accepted message lost', r.lost === 0, `${r.lost} lost of ${r.accepted} accepted`],
  ['No duplicate delivery', r.duplicates === 0, `${r.duplicates} duplicates`],
  ['Every send accepted or refused for a reason', r.failedSend === 0, `${r.failedSend} sends failed after retries`],
  ['p95 end-to-end under 10 s outside chaos windows', r.calmLatencyMs?.p95 != null && r.calmLatencyMs.p95 < 10000, `p95 ${r.calmLatencyMs?.p95} ms over ${r.calmLatencyMs?.count} messages (all messages: p95 ${r.latencyMs.p95} ms)`],
]
const ok = targets.every(t => t[1])
const lines = [
  `# Soak and chaos report (${r.run})`, '',
  `Started ${r.startedAt}, ${r.minutes} minutes at ${r.rate} messages per second, servers: ${r.servers}.`, '',
  `**Result: ${ok ? 'PASSED' : 'FAILED'}**`, '',
  '| Target | Result | Measured |', '|---|---|---|',
  ...targets.map(([n, pass, m]) => `| ${n} | ${pass ? 'pass' : '**fail**'} | ${m} |`), '',
  '## Numbers', '',
  `| Sent | Accepted | Refused | Delivered (counter) | Duplicates | Lost | Error messages | p50 | p95 | p99 | max |`,
  `|---|---|---|---|---|---|---|---|---|---|---|`,
  `| ${r.sent} | ${r.accepted} | ${r.refused} | ${r.delivered} | ${r.duplicates} | ${r.lost} | ${r.errorMessages ?? '?'} | ${r.latencyMs.p50} ms | ${r.latencyMs.p95} ms | ${r.latencyMs.p99} ms | ${r.latencyMs.max} ms |`, '',
  `The counter refused ${r.counterRefusedWhileDown} deliveries during its outage; NexBridge retried them.`, '',
  '## Timeline', '', '| Time (UTC) | Event | Detail |', '|---|---|---|',
  ...r.events.map(e => `| ${e.at.slice(11, 19)} | ${e.kind} | ${String(e.detail).replace(/\|/g, '/')} |`), '',
  'Delivered and duplicates are counted by the independent counter (tools/soak/counter.mjs), not by NexBridge.',
]
fs.writeFileSync(outFile, lines.join('\n') + '\n')
console.log(`${ok ? 'PASSED' : 'FAILED'}: report written to ${outFile}`)
process.exit(ok ? 0 : 1)
