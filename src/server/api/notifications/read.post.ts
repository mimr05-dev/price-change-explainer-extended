import { defineEventHandler } from 'h3'
import { useDb } from '../../utils/app'
import { requireUser } from '../../utils/auth'

export default defineEventHandler((event) => {
  const u = requireUser(event)
  useDb().prepare('UPDATE notifications SET read_at = ? WHERE (user_id = ? OR role = ?) AND read_at IS NULL')
    .run(new Date().toISOString(), u.id, u.role)
  return { ok: true }
})
