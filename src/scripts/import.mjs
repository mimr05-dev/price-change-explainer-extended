// Import the legacy export files (read only). It can run again at any time
// To run: npm run import -- --exports DIR --company DIR
import './_env.mjs'
import { loadConfig } from '../server/lib/config.mjs'
import { migrate, openDb } from '../server/lib/db.mjs'
import { runImport } from '../server/lib/importer.mjs'

const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined }
const cfg = loadConfig()
const exportsDir = arg('--exports') || cfg.EXPORTS_DIR
const companyDir = arg('--company') || cfg.COMPANY_DIR
if (!exportsDir || !companyDir) { console.error('set EXPORTS_DIR and COMPANY_DIR, or pass --exports and --company'); process.exit(2) }
const db = openDb(cfg.DATABASE_FILE)
migrate(db)
const r = await runImport(db, { exportsDir, companyDir })
console.log(JSON.stringify({ ok: r.ok, reproducesSap: r.recostOk, issues: r.issues.length, error: r.error }))
for (const i of r.issues) console.log(`flagged ${i.kind}: ${i.detail}`)
db.close()
process.exit(r.ok ? 0 : 1)
