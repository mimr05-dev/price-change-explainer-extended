// PR-15 capacity check: 20 users at once against a running production server
// To run: set BASE, LOAD_EMAIL and LOAD_PASSWORD, then npm run loadtest
// Signs in once for each role it needs, then calls the main pages and API calls for 15 s each with 20 connections
import autocannon from 'autocannon'

const BASE = process.env.BASE || 'http://127.0.0.1:3000'
async function login(email, password) {
  const r = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) })
  if (!r.ok) throw new Error(`login failed for ${email}: ${r.status}`)
  return r.headers.get('set-cookie').split(';')[0]
}
const pw = process.env.LOAD_PASSWORD || 'Demo-Password-2026'
const cookies = {
  supplier: await login(process.env.LOAD_SUPPLIER || 'harmoni@demo.example', pw),
  manager: await login(process.env.LOAD_MANAGER || 'manager@demo.example', pw),
  procurement: await login(process.env.LOAD_PROCUREMENT || 'procurement@demo.example', pw),
}
const targets = [
  ['Sign-in page (HTML)', '/login', null],
  ['Supplier page (HTML)', '/supplier', 'supplier'],
  ['Supplier items + latest prices', '/api/supplier/items', 'supplier'],
  ['Supplier history', '/api/supplier/submissions', 'supplier'],
  ['Approval queue', '/api/manager/queue', 'manager'],
  ['Procurement re-costing (product 200001)', '/api/procurement/products/200001', 'procurement'],
  ['Procurement page (HTML)', '/procurement/200001', 'procurement'],
]
const rows = []
for (const [name, path, who] of targets) {
  const r = await autocannon({ url: BASE + path, connections: 20, duration: Number(process.env.LOAD_SECONDS || 15),
    headers: who ? { cookie: cookies[who] } : {} })
  rows.push({ name, requests: r.requests.total, p50: r.latency.p50, p95: r.latency.p97_5 ?? r.latency.p95, p99: r.latency.p99,
    errors: r.errors + r.non2xx })
}
console.log('| Page or call | Requests | p50 ms | p95 ms (p97.5 shown if p95 not reported) | p99 ms | Errors |')
console.log('|---|---|---|---|---|---|')
for (const x of rows) console.log(`| ${x.name} | ${x.requests} | ${x.p50} | ${x.p95} | ${x.p99} | ${x.errors} |`)
const worst = Math.max(...rows.map(x => x.p95))
console.log(`\nWorst p95: ${worst} ms (target under 1000 ms) -> ${worst < 1000 ? 'PASS' : 'FAIL'}`)
