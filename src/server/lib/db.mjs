// SQLite database: one file, on a Docker volume or in the user's data folder
// Money is kept as TEXT holding an exact decimal and is only calculated with decimal.js
// Dates are 'YYYY-MM-DD' calendar dates in Malaysia (Asia/Kuala_Lumpur), timestamps are ISO 8601 UTC
import fs from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { MIGRATIONS } from './migrations.mjs'

let instance = null

export function openDb(file, { readonly = false } = {}) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true })
  const db = new Database(file, { readonly })
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  db.pragma('busy_timeout = 5000')
  return db
}

export function migrate(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)`)
  const done = new Set(db.prepare('SELECT version FROM schema_migrations').all().map(r => r.version))
  const applied = []
  for (const m of MIGRATIONS) {
    if (done.has(m.version)) continue
    db.transaction(() => {
      db.exec(m.sql)
      db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
        .run(m.version, m.name, new Date().toISOString())
    })()
    applied.push(m.name)
  }
  return applied
}

export function getDb(file) {
  if (!instance) {
    instance = openDb(file)
    migrate(instance)
  }
  return instance
}

export function closeDb() {
  if (instance) {
    instance.close()
    instance = null
  }
}

// for the tests: use the given database as the shared one
export function setDb(db) {
  instance = db
}
