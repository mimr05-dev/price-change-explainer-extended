// Sessions, login with lock-out, and the role check every route uses
import crypto from 'node:crypto'
import type { H3Event } from 'h3'
import { createError, deleteCookie, getCookie, setCookie } from 'h3'
import { checkPassword, hashPassword } from '../lib/users.mjs'
import { audit, log, type Role, type SessionUser, useConfig, useDb } from './app'

export const COOKIE = 'pcx_session'
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex')
let dummyHash: string | null = null // an unknown email takes as long as a wrong password

export function cookieOptions() {
  const cfg = useConfig()
  return {
    httpOnly: true,
    sameSite: 'strict' as const,
    secure: cfg.COOKIE_SECURE === '1',
    path: '/',
    maxAge: Number(cfg.SESSION_HOURS) * 3600,
  }
}

export function currentUser(event: H3Event): SessionUser | null {
  if (event.context.user !== undefined) return event.context.user
  const token = getCookie(event, COOKIE)
  let user: SessionUser | null = null
  if (token && token.length < 200) {
    user = useDb().prepare(`SELECT u.id, u.email, u.name, u.role, u.vendor, u.must_change_password
      FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > ? AND u.disabled = 0`).get(sha(token), new Date().toISOString()) as SessionUser | null
  }
  event.context.user = user
  return user
}

// Every server route calls this: who is signed in, and is their role allowed
export function requireUser(event: H3Event, roles?: Role[], { allowPasswordChange = false } = {}): SessionUser {
  const user = currentUser(event)
  if (!user) throw createError({ statusCode: 401, statusMessage: 'Please sign in.' })
  if (user.must_change_password && !allowPasswordChange) {
    throw createError({ statusCode: 403, statusMessage: 'Please change your password first.' })
  }
  if (roles && !roles.includes(user.role)) {
    log('warn', 'access denied', { user: user.id, role: user.role, path: event.path, requestId: event.context.requestId })
    throw createError({ statusCode: 403, statusMessage: 'You do not have access to this.' })
  }
  return user
}

export function login(event: H3Event, email: string, password: string) {
  const cfg = useConfig()
  const db = useDb()
  const now = new Date()
  const u = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase()) as
    (SessionUser & { password_hash: string, disabled: number, failed_logins: number, locked_until: string | null }) | undefined
  const fail = (why: string) => {
    audit(event, { action: 'login_failed', entity: 'user', entityId: u?.id, reason: why, actor: u ? { id: u.id, email: u.email } : null })
    // the same message for every failure, so the page does not show which accounts exist
    return createError({ statusCode: 401, statusMessage: 'Email or password is wrong, or the account is locked.' })
  }
  if (!u) {
    dummyHash ??= hashPassword(crypto.randomBytes(16).toString('hex'))
    checkPassword(password, dummyHash)
    throw fail('unknown email')
  }
  if (u.disabled) throw fail('account disabled')
  if (u.locked_until && u.locked_until > now.toISOString()) throw fail('account locked')
  if (!checkPassword(password, u.password_hash)) {
    const failures = u.failed_logins + 1
    const lock = failures >= Number(cfg.LOGIN_MAX_FAILURES)
    db.prepare('UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?').run(lock ? 0 : failures,
      lock ? new Date(now.getTime() + Number(cfg.LOGIN_LOCK_MINUTES) * 60000).toISOString() : u.locked_until, u.id)
    if (lock) audit(event, { action: 'account_locked', entity: 'user', entityId: u.id, actor: { id: u.id, email: u.email } })
    throw fail('wrong password')
  }
  db.prepare('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?').run(u.id)
  const token = crypto.randomBytes(32).toString('base64url')
  const expires = new Date(now.getTime() + Number(cfg.SESSION_HOURS) * 3600 * 1000)
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now.toISOString())
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run(sha(token), u.id, now.toISOString(), expires.toISOString())
  setCookie(event, COOKIE, token, cookieOptions())
  audit(event, { action: 'login', entity: 'user', entityId: u.id, actor: { id: u.id, email: u.email } })
  return { id: u.id, email: u.email, name: u.name, role: u.role, vendor: u.vendor, mustChangePassword: !!u.must_change_password }
}

export function logout(event: H3Event) {
  const token = getCookie(event, COOKIE)
  const user = currentUser(event)
  if (token) useDb().prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(token))
  deleteCookie(event, COOKIE, cookieOptions())
  if (user) audit(event, { action: 'logout', entity: 'user', entityId: user.id })
}

export function endSessionsOf(userId: number) {
  useDb().prepare('DELETE FROM sessions WHERE user_id = ?').run(userId)
}
