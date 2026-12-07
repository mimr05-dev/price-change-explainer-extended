import { createError, defineEventHandler } from 'h3'
import { audit, useDb } from '../../../utils/app'
import { endSessionsOf, requireUser } from '../../../utils/auth'
import { body, idParam } from '../../../utils/http'
import { userUpdateSchema } from '../../../utils/schemas'

export default defineEventHandler(async (event) => {
  const admin = requireUser(event, ['admin'])
  const id = idParam(event)
  const b = await body(event, userUpdateSchema)
  if (id === admin.id && b.disabled) throw createError({ statusCode: 400, statusMessage: 'You cannot disable your own account.' })
  const db = useDb()
  const before = db.prepare('SELECT disabled, locked_until FROM users WHERE id = ?').get(id)
  if (!before) throw createError({ statusCode: 404, statusMessage: 'Account not found.' })
  if (b.disabled !== undefined) {
    db.prepare('UPDATE users SET disabled = ? WHERE id = ?').run(b.disabled ? 1 : 0, id)
    if (b.disabled) endSessionsOf(id)
  }
  if (b.unlock) db.prepare('UPDATE users SET locked_until = NULL, failed_logins = 0 WHERE id = ?').run(id)
  audit(event, { action: b.disabled ? 'user_disabled' : (b.disabled === false ? 'user_enabled' : 'user_unlocked'), entity: 'user',
    entityId: id, oldValue: before, newValue: b })
  return { ok: true }
})
