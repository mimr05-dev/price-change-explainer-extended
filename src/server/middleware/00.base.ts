// Runs before every request: request id, access log, security headers, request size limit and API rate limit
import crypto from 'node:crypto'
import { createError, defineEventHandler, getRequestHeader, getRequestIP, setResponseHeader } from 'h3'
import { log, useConfig } from '../utils/app'
import { hit } from '../utils/ratelimit'

const MAX_BODY = 32 * 1024

export default defineEventHandler((event) => {
  const id = (getRequestHeader(event, 'x-request-id') || '').replace(/[^\w-]/g, '').slice(0, 64) || crypto.randomUUID()
  event.context.requestId = id
  const started = Date.now()
  setResponseHeader(event, 'X-Request-Id', id)
  setResponseHeader(event, 'Content-Security-Policy', [
    "default-src 'self'", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data:",
    "connect-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
  ].join('; '))
  setResponseHeader(event, 'X-Content-Type-Options', 'nosniff')
  setResponseHeader(event, 'X-Frame-Options', 'DENY')
  setResponseHeader(event, 'Referrer-Policy', 'no-referrer')
  setResponseHeader(event, 'Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  if (useConfig().COOKIE_SECURE === '1') setResponseHeader(event, 'Strict-Transport-Security', 'max-age=31536000')

  const path = event.path || ''
  if (path.startsWith('/api/')) {
    setResponseHeader(event, 'Cache-Control', 'no-store')
    const len = Number(getRequestHeader(event, 'content-length') || 0)
    if (len > MAX_BODY) throw createError({ statusCode: 413, statusMessage: 'Request too large.' })
    const ip = getRequestIP(event, { xForwardedFor: true }) || 'local'
    if (!hit(`api:${ip}`, Number(useConfig().API_RATE_PER_MIN))) {
      throw createError({ statusCode: 429, statusMessage: 'Too many requests. Please wait a minute.' })
    }
    // a call that changes data must come from our own page, so a form on another site cannot post here
    const method = event.method
    if (method !== 'GET' && method !== 'HEAD') {
      const origin = getRequestHeader(event, 'origin')
      const host = getRequestHeader(event, 'host')
      if (origin && host && new URL(origin).host !== host) {
        throw createError({ statusCode: 403, statusMessage: 'Cross-site request refused.' })
      }
    }
    event.node.res.on('finish', () => {
      const user = event.context.user as { id: number } | null | undefined
      log('info', 'request', { requestId: id, method, path: path.split('?')[0], status: event.node.res.statusCode,
        ms: Date.now() - started, user: user?.id ?? null })
    })
  }
})
