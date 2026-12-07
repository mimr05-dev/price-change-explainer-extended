import { createError, defineEventHandler, getRequestIP } from 'h3'
import { login } from '../../utils/auth'
import { body } from '../../utils/http'
import { hit } from '../../utils/ratelimit'
import { loginSchema } from '../../utils/schemas'

export default defineEventHandler(async (event) => {
  const ip = getRequestIP(event, { xForwardedFor: true }) || 'local'
  if (!hit(`login:${ip}`, 20)) throw createError({ statusCode: 429, statusMessage: 'Too many sign-in attempts. Wait a minute.' })
  const { email, password } = await body(event, loginSchema)
  return login(event, email, password)
})
