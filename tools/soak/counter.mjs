// Independent counter: an HTTP endpoint NexBridge delivers to. It counts every message by its sequence id, so lost and
// duplicated deliveries are found without trusting NexBridge's own numbers.
//   node counter.mjs [port=7070]   GET /stats   POST /down?seconds=30 (simulate an outage)   POST /reset
import http from 'node:http'
const port = Number(process.argv[2] ?? 7070)
const seen = new Map()   // seq -> { count, first }
let duplicates = 0, bad = 0, downUntil = 0, refusedWhileDown = 0
const latencies = []
export function start(p = port) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x')
    if (req.method === 'GET' && url.pathname === '/stats') {
      res.setHeader('Content-Type', 'application/json')
      return res.end(JSON.stringify({ unique: seen.size, duplicates, bad, refusedWhileDown, latencies: latencies.slice(-200000) }))
    }
    if (req.method === 'POST' && url.pathname === '/down') { downUntil = Date.now() + 1000 * Number(url.searchParams.get('seconds') ?? 30); return res.end('down') }
    if (req.method === 'POST' && url.pathname === '/reset') { seen.clear(); duplicates = 0; bad = 0; refusedWhileDown = 0; latencies.length = 0; return res.end('reset') }
    let body = ''
    req.on('data', c => { body += c; if (body.length > 20_000_000) req.destroy() })
    req.on('end', () => {
      if (Date.now() < downUntil) { refusedWhileDown++; res.statusCode = 503; return res.end('down') }
      const m = /SOAK-([a-z0-9]+)-(\d+)-(\d+)/.exec(body)
      if (!m) { bad++; res.statusCode = 400; return res.end('no sequence id') }
      const key = `${m[1]}-${m[2]}`
      const prev = seen.get(key)
      if (prev) { prev.count++; duplicates++ } else { seen.set(key, { count: 1 }); latencies.push([Number(m[3]), Date.now() - Number(m[3])]) }
      res.end('ok')
    })
  })
  return new Promise(r => server.listen(p, () => r(server)))
}
if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('counter.mjs')) {
  await start()
  console.log(`counter on http://localhost:${port}`)
}
