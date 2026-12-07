# Capacity measurement (PR-15)

**Goal:** 20 users at once; pages (not the AI answer) under 1 second at the 95th percentile.

**How:** `npm run loadtest` (scripts/loadtest.mjs, autocannon) against the **production build** started with
`npm start`, sample data, 20 concurrent connections for 15 seconds per page or call, each with a signed-in session.
Measured 7 December 2026 on the build machine (2 vCPU Linux container, Node 22). Rate limit raised for the test
(`API_RATE_PER_MIN`), otherwise identical to production.

| Page or call | Requests | p50 ms | p95 ms (p97.5 shown if p95 not reported) | p99 ms | Errors |
|---|---|---|---|---|---|
| Sign-in page (HTML) | 8991 | 30 | 59 | 65 | 0 |
| Supplier page (HTML) | 5167 | 53 | 93 | 100 | 0 |
| Supplier items + latest prices | 16754 | 14 | 45 | 52 | 0 |
| Supplier history | 62361 | 3 | 14 | 17 | 0 |
| Approval queue | 98661 | 2 | 12 | 15 | 0 |
| Procurement re-costing (product 200001) | 3348 | 83 | 185 | 228 | 0 |
| Procurement page (HTML) | 2117 | 135 | 222 | 247 | 0 |

Worst p95: 222 ms (target under 1000 ms) -> PASS

Every page and call answers well under 1 second at 20 concurrent users, with no errors (the
re-costing of a full product, the heaviest call, at 185 ms). With users thinking between clicks, 20 real users create
far less load than 20 connections firing continuously.

**AI answer:** not part of the target. The page shows a spinner with "up to 30 seconds"; the server stops waiting at
25 seconds (`LLM_TIMEOUT_MS`), retries once if the service was busy, and otherwise shows the answer built without AI.

Re-run on your own server and replace the table: `BASE=http://127.0.0.1:3000 npm run loadtest`
(set `LOAD_SUPPLIER`, `LOAD_MANAGER`, `LOAD_PROCUREMENT`, `LOAD_PASSWORD` for real test accounts).
