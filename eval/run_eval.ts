// Scenario 2 evaluation
// To run from src: npx vite-node ../eval/run_eval.ts -- --exports <exports> --company <company_files> --model <model name>
//
// For each case: a new database from the full legacy files -> enter the test submissions -> ask for the explanation -> score
//
// The score counts:
// 1. reasons found   - the expected submissions the answer cites
// 2. reasons made up - a cited submission that is not a real reason for that item
// 3. unexplained items and cautions
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import '../src/scripts/_env.mjs' // read the settings in .env, the key included
import { loadConfig } from '../src/server/lib/config.mjs'
import { migrate, openDb } from '../src/server/lib/db.mjs'
import { runImport } from '../src/server/lib/importer.mjs'
import { createUser } from '../src/server/lib/users.mjs'
import { explain, facts } from '../src/server/utils/ai'
import { createSubmission, decide } from '../src/server/utils/prices'
import { recost } from '../src/server/utils/recost'

const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined }
const exportsDir = arg('--exports')!, companyDir = arg('--company')!
if (!exportsDir || !companyDir) throw new Error('pass --exports and --company (the full legacy folders)')
const cfg = { ...loadConfig() } as Record<string, string>
// USD for one million input and output tokens of each model we compare
const MODEL_PRICES: Record<string, [string, string]> = {
  'gpt-6-luna': ['0.10', '0.50'],
  'gpt-5.6-luna': ['0.20', '1.20'],
}
const model = arg('--model')
if (model) {
  cfg.LLM_MODEL = model
  // use the price of the model we run, so the run log cost is right
  if (MODEL_PRICES[model]) [cfg.LLM_PRICE_IN_PER_M, cfg.LLM_PRICE_OUT_PER_M] = MODEL_PRICES[model]
}
if (arg('--provider')) cfg.LLM_PROVIDER = arg('--provider')!
cfg.AI_USER_PER_MIN = '1000'
const here = path.dirname(fileURLToPath(import.meta.url))
const cases = JSON.parse(fs.readFileSync(path.join(here, 'test_set.json'), 'utf8')).cases
const results = []
const runLogFile = path.join(here, '..', 'logs', 'run_log.jsonl')
fs.mkdirSync(path.dirname(runLogFile), { recursive: true })
for (const c of cases) {
  const db = openDb(':memory:')
  migrate(db)
  await runImport(db, { exportsDir, companyDir })
  const mgr = createUser(db, { email: 'm@e.x', name: 'm', role: 'item_manager', password: 'Eval-password-123', mustChange: false })
  const ids: Record<string, string> = {}
  for (const s of c.submissions) {
    const uid = createUser(db, { email: `${s.ref}${s.vendor}@e.x`, name: s.vendor, role: 'supplier', vendor: s.vendor, password: 'Eval-password-123', mustChange: false })
    const r = createSubmission(db, { id: uid, email: '', name: '', role: 'supplier', vendor: s.vendor, must_change_password: 0 },
      { material: s.material, price: s.price, currency: s.currency, per: s.per, effectiveDate: '2027-01-01', reason: s.reason },
      { largePct: 30, today: '2026-12-07' })
    if (s.approve) decide(db, { id: mgr, email: '', name: '', role: 'item_manager', vendor: null, must_change_password: 0 }, r.id, true, '')
    ids[s.ref] = `S${r.id}`
  }
  const f = facts(recost(db, c.product, '2027-01-01', !!c.include_pending)!)
  const out = await explain(db, cfg, f, 1)
  // copy the call into the persistent run log
  const call = db.prepare('SELECT * FROM ai_calls ORDER BY id DESC LIMIT 1').get() as Record<string, unknown>
  fs.appendFileSync(runLogFile, JSON.stringify({ case: c.id, ...call }) + '\n') // no key is ever in a call record
  const a = out.answer as { themes: { submission_ids: string[] }[], unexplained: { component: string }[], cautions: string[] }
  const cited = new Set(a.themes.flatMap(t => t.submission_ids))
  const expected = (c.expect_cited as string[]).map(r => ids[r])
  const found = expected.filter(id => cited.has(id)).length
  const madeUp = [...cited].filter(id => !expected.includes(id)).length
  const unexplOk = (c.expect_unexplained as string[]).every(comp => a.unexplained.some(u => u.component === comp))
  // each expected caution lists the words that count for it, split by |
  const cautionOk = (c.expect_caution as string[]).every(w => a.cautions.some(x => w.split('|').some(alt => x.toLowerCase().includes(alt))))
  results.push({ id: c.id, product: c.product, hard: c.hard_case, found, expected: expected.length, madeUp, unexplOk, cautionOk,
    usedAi: out.usedAi, error: out.error, validation: out.validationErrors, ms: out.ms, tin: out.tokensIn, tout: out.tokensOut, cost: out.costUsd })
}
const name = cfg.LLM_PROVIDER === 'stub' ? 'stub' : cfg.LLM_MODEL
fs.writeFileSync(path.join(here, `results_${name.replace(/\//g, '_')}.json`), JSON.stringify(results, null, 2))
console.log('| Q | Product | Hard case | Reasons found | Made up | Unexplained right | Cautions right | AI used |')
console.log('|---|---|---|---|---|---|---|---|')
for (const r of results) {
  console.log(`| ${r.id} | ${r.product} | ${r.hard} | ${r.found}/${r.expected} | ${r.madeUp} | ${r.unexplOk ? 'yes' : 'NO'} | ${r.cautionOk ? 'yes' : 'NO'} | ${name === 'stub' ? 'stub' : (r.usedAi ? 'yes' : 'no (fallback: ' + (r.error || r.validation[0]) + ')')} |`)
}
console.log(`\nModel ${name}: found ${results.reduce((a, r) => a + r.found, 0)}/${results.reduce((a, r) => a + r.expected, 0)}, made up ${results.reduce((a, r) => a + r.madeUp, 0)}`)
