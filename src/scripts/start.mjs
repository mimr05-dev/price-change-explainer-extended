// Production start (PR-1): apply the migrations, then run the built server in .output, never the dev server
import './_env.mjs'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadConfig } from '../server/lib/config.mjs'
import { migrate, openDb } from '../server/lib/db.mjs'

const cfg = loadConfig()
const server = fileURLToPath(new URL('../.output/server/index.mjs', import.meta.url))
if (!fs.existsSync(server)) {
  console.error(JSON.stringify({ level: 'error', msg: 'no production build found: run `npm run build` first' }))
  process.exit(1)
}
const db = openDb(cfg.DATABASE_FILE)
const applied = migrate(db)
db.close()
console.log(JSON.stringify({ time: new Date().toISOString(), level: 'info', msg: 'starting', node: process.version,
  migrationsApplied: applied, host: cfg.HOST, port: cfg.PORT }))
process.env.NITRO_HOST = cfg.HOST
process.env.NITRO_PORT = cfg.PORT
await import(new URL('../.output/server/index.mjs', import.meta.url).href)
