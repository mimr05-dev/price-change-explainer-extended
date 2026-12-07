// Accounts: password hashing and creating users. Used by the API and the command line scripts
import bcrypt from 'bcryptjs'

export const ROLES = ['supplier', 'item_manager', 'procurement', 'admin']
const ROUNDS = 12

export function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 12) return 'Password must be at least 12 characters.'
  if (pw.length > 200) return 'Password is too long.'
  if (!/[a-z]/i.test(pw) || !/\d/.test(pw)) return 'Use letters and at least one number.'
  if (/^(password|changeme|admin|letmein|qwerty)/i.test(pw)) return 'That password is too easy to guess.'
  return null
}

export const hashPassword = pw => bcrypt.hashSync(pw, ROUNDS)
export const checkPassword = (pw, hash) => bcrypt.compareSync(pw, hash)

/**
 * @param {import('better-sqlite3').Database} db
 * @param {{ email: string, name: string, role: string, vendor?: string | null, password: string, mustChange?: boolean }} u
 * @param {{ id: number, email: string } | null} [actor]
 * @param {string | null} [requestId]
 */
export function createUser(db, { email, name, role, vendor = null, password, mustChange = true }, actor = null, requestId = null) {
  if (!ROLES.includes(role)) throw new Error('unknown role')
  const problem = passwordProblem(password)
  if (problem) throw new Error(problem)
  if (role === 'supplier' && !vendor) throw new Error('a supplier account needs its SAP vendor number')
  const now = new Date().toISOString()
  const id = db.transaction(() => {
    const r = db.prepare(`INSERT INTO users (email, name, role, vendor, password_hash, must_change_password, created_at, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(email.trim().toLowerCase(), name.trim(), role, role === 'supplier' ? vendor : null,
      hashPassword(password), mustChange ? 1 : 0, now, actor?.id ?? null)
    db.prepare(`INSERT INTO audit_log (at, actor_id, actor_email, action, entity, entity_id, new_value, request_id)
      VALUES (?, ?, ?, 'user_created', 'user', ?, ?, ?)`)
      .run(now, actor?.id ?? null, actor?.email ?? 'system', String(r.lastInsertRowid),
        JSON.stringify({ email, name, role, vendor }), requestId)
    return r.lastInsertRowid
  })()
  return Number(id)
}

export const userCount = db => db.prepare('SELECT COUNT(*) AS n FROM users').get().n
