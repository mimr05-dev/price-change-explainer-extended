import { defineEventHandler } from 'h3'
import { logout } from '../../utils/auth'

export default defineEventHandler((event) => {
  logout(event)
  return { ok: true }
})
