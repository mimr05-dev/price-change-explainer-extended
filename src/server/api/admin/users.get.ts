import { defineEventHandler } from 'h3'
import { useDb } from '../../utils/app'
import { requireUser } from '../../utils/auth'

export default defineEventHandler((event) => {
  requireUser(event, ['admin'])
  const db = useDb()
  return {
    users: db.prepare(`SELECT u.id, u.email, u.name, u.role, u.vendor, v.name AS vendor_name, u.disabled, u.locked_until,
      u.must_change_password, u.created_at FROM users u LEFT JOIN legacy_vendors v ON v.vendor = u.vendor ORDER BY u.role, u.email`).all(),
    vendors: db.prepare('SELECT vendor, name FROM legacy_vendors ORDER BY name').all(),
  }
})
