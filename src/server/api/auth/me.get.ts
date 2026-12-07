import { defineEventHandler } from 'h3'
import { currentUser } from '../../utils/auth'
import { useDb } from '../../utils/app'

export default defineEventHandler((event) => {
  const u = currentUser(event)
  if (!u) return { user: null }
  const unread = useDb().prepare(`SELECT id, at, message FROM notifications WHERE (user_id = ? OR role = ?) AND read_at IS NULL
    ORDER BY id DESC LIMIT 20`).all(u.id, u.role)
  return { user: { id: u.id, email: u.email, name: u.name, role: u.role, vendor: u.vendor, mustChangePassword: !!u.must_change_password }, notifications: unread }
})
