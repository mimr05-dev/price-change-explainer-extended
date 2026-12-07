// PR-2: state of the app and its database, no secrets and no personal data
import { defineEventHandler, setResponseStatus } from 'h3'
import { latestImport } from '../lib/importer.mjs'
import { useDb } from '../utils/app'

const started = Date.now()
export default defineEventHandler((event) => {
  try {
    const db = useDb()
    db.prepare('SELECT 1').get()
    const imp = latestImport(db) as { finished_at: string, recost_ok: number, costing_date: string } | null
    const ver = db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get() as { v: number }
    return { status: 'ok', app: 'ok', database: 'ok', schemaVersion: ver.v, uptimeSeconds: Math.round((Date.now() - started) / 1000),
      legacyImport: imp ? { at: imp.finished_at, costingDate: imp.costing_date, reproducesSap: !!imp.recost_ok } : null }
  } catch {
    setResponseStatus(event, 503)
    return { status: 'error', app: 'ok', database: 'unavailable' }
  }
})
