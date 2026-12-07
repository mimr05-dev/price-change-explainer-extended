// PR-5 restore: replace the database with a backup. The app must be stopped first
// To run: npm run restore -- --from FILE
import './_env.mjs'
import fs from 'node:fs'
import { loadConfig } from '../server/lib/config.mjs'
import { migrate, openDb } from '../server/lib/db.mjs'

const i = process.argv.indexOf('--from')
const from = i > 0 ? process.argv[i + 1] : null
if (!from || !fs.existsSync(from)) { console.error('usage: npm run restore -- --from <backup file>'); process.exit(2) }
const probe = openDb(from, { readonly: true })
const ok = probe.prepare("SELECT name FROM sqlite_master WHERE name = 'submissions'").get()
probe.close()
if (!ok) { console.error('that file is not a backup of this system'); process.exit(2) }
const target = loadConfig().DATABASE_FILE
for (const ext of ['', '-wal', '-shm']) if (fs.existsSync(target + ext)) fs.renameSync(target + ext, `${target}${ext}.before-restore`)
fs.copyFileSync(from, target)
const db = openDb(target)
migrate(db) // a backup from an older version is brought up to date
const n = db.prepare('SELECT COUNT(*) AS n FROM submissions').get().n
db.close()
console.log(JSON.stringify({ level: 'info', msg: 'restored', from, submissions: n, previousKeptAs: `${target}.before-restore` }))
