// Import runs, flagged legacy data (unknown suppliers and items) and the latest audit records
import { defineEventHandler, getQuery } from 'h3'
import { useDb } from '../../utils/app'
import { requireUser } from '../../utils/auth'

export default defineEventHandler((event) => {
  requireUser(event, ['admin', 'item_manager'])
  const db = useDb()
  const limit = Math.min(500, Math.max(10, Number(getQuery(event).limit) || 100))
  const last = db.prepare('SELECT * FROM import_runs ORDER BY id DESC LIMIT 1').get() as { id: number } | undefined
  return {
    lastImport: last ?? null,
    issues: last ? db.prepare('SELECT kind, detail FROM import_issues WHERE run_id = ? ORDER BY kind').all(last.id) : [],
    audit: db.prepare(`SELECT id, at, actor_email, action, entity, entity_id, old_value, new_value, reason, request_id
      FROM audit_log ORDER BY id DESC LIMIT ?`).all(limit),
    ai: db.prepare(`SELECT day, COUNT(*) AS calls, SUM(tokens_in) AS tokens_in, SUM(tokens_out) AS tokens_out,
      ROUND(SUM(CAST(cost_usd AS REAL)), 6) AS cost_usd, SUM(valid) AS valid FROM ai_calls GROUP BY day ORDER BY day DESC LIMIT 14`).all(),
  }
})
