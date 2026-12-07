import { createError, defineEventHandler } from 'h3'
import { checkPassword, hashPassword, passwordProblem } from '../../lib/users.mjs'
import { audit, useDb } from '../../utils/app'
import { requireUser } from '../../utils/auth'
import { body } from '../../utils/http'
import { passwordChangeSchema } from '../../utils/schemas'

export default defineEventHandler(async (event) => {
  const user = requireUser(event, undefined, { allowPasswordChange: true })
  const { current, next } = await body(event, passwordChangeSchema)
  const db = useDb()
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id) as { password_hash: string }
  if (!checkPassword(current, row.password_hash)) throw createError({ statusCode: 400, statusMessage: 'Your current password is wrong.' })
  const problem = passwordProblem(next)
  if (problem) throw createError({ statusCode: 400, statusMessage: problem })
  if (current === next) throw createError({ statusCode: 400, statusMessage: 'Choose a new password.' })
  db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?').run(hashPassword(next), user.id)
  audit(event, { action: 'password_changed', entity: 'user', entityId: user.id })
  return { ok: true }
})
