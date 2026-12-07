// PR-5 backup: a full copy of the live database (SQLite online backup), safe while the app runs
// To run: npm run backup -- --out FILE
import './_env.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { loadConfig } from '../server/lib/config.mjs'
import { openDb } from '../server/lib/db.mjs'

const cfg = loadConfig()
const i = process.argv.indexOf('--out')
const out = i > 0 ? process.argv[i + 1]
  : path.join(cfg.DATA_DIR, 'backups', `app-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`)
fs.mkdirSync(path.dirname(out), { recursive: true })
const db = openDb(cfg.DATABASE_FILE)
await db.backup(out)
db.close()
const check = openDb(out, { readonly: true })
const n = check.prepare('SELECT COUNT(*) AS n FROM submissions').get().n
check.close()
console.log(JSON.stringify({ level: 'info', msg: 'backup written', file: out, submissions: n }))
