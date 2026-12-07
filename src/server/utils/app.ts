// Helpers for the server routes: settings, database, logs, audit trail and outbox
import type { H3Event } from 'h3'
import type Database from 'better-sqlite3'
import type { DEFAULTS} from '../lib/config.mjs';
import { loadConfig } from '../lib/config.mjs'
import { getDb } from '../lib/db.mjs'

export type Role = 'supplier' | 'item_manager' | 'procurement' | 'admin'
export interface SessionUser { id: number, email: string, name: string, role: Role, vendor: string | null, must_change_password: number }

export type Config = { [K in keyof typeof DEFAULTS]: string }
export const useConfig = () => loadConfig() as Config
export const useDb = (): Database.Database => getDb(useConfig().DATABASE_FILE)

const LEVELS: Record<string, number> = { debug: 10, info: 20, warn: 30, error: 40 }
export function log(level: 'debug' | 'info' | 'warn' | 'error', msg: string, fields: Record<string, unknown> = {}) {
  if ((LEVELS[level] ?? 20) < (LEVELS[useConfig().LOG_LEVEL ?? 'info'] ?? 20)) return
  // one JSON object per line on the console, never secrets, passwords or supplier contact details
  const line = JSON.stringify({ time: new Date().toISOString(), level, msg, ...fields })
  if (level === 'error' || level === 'warn') console.error(line)
  else console.log(line)
}

export const requestId = (event: H3Event) => (event.context.requestId as string) || null

export function audit(event: H3Event | null, entry: { action: string, entity?: string, entityId?: string | number,
  oldValue?: unknown, newValue?: unknown, reason?: string | null, actor?: { id: number, email: string } | null }) {
  const actor = entry.actor ?? (event?.context.user as SessionUser | undefined) ?? null
  useDb().prepare(`INSERT INTO audit_log (at, actor_id, actor_email, action, entity, entity_id, old_value, new_value, reason, request_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(new Date().toISOString(), actor?.id ?? null, actor?.email ?? null,
    entry.action, entry.entity ?? null, entry.entityId != null ? String(entry.entityId) : null,
    entry.oldValue === undefined ? null : JSON.stringify(entry.oldValue),
    entry.newValue === undefined ? null : JSON.stringify(entry.newValue), entry.reason ?? null,
    event ? requestId(event) : null)
}

// e-mail is simulated, messages go to an outbox shown on the page and to the log
export function notify(target: { userId?: number, role?: Role }, message: string) {
  useDb().prepare('INSERT INTO notifications (at, user_id, role, message) VALUES (?, ?, ?, ?)')
    .run(new Date().toISOString(), target.userId ?? null, target.role ?? null, message)
  log('info', 'notification queued (simulated e-mail)', { to: target.userId ? `user:${target.userId}` : `role:${target.role}` })
}

// Business dates are calendar dates in Malaysia (UTC+8). A price starts at 00:00 on its date there
export function todayBusiness(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: useConfig().TZ_BUSINESS, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date())
}
