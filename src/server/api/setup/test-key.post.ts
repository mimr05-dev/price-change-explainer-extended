import { createError, defineEventHandler } from 'h3'
import { z } from 'zod'
import { userCount } from '../../lib/users.mjs'
import { useConfig, useDb } from '../../utils/app'
import { body } from '../../utils/http'
import { isLocal } from '../../utils/local'

// One small request to check an AI key. Only during setup on this computer, or by an administrator later
export default defineEventHandler(async (event) => {
  const { requireUser } = await import('../../utils/auth')
  if (userCount(useDb()) > 0) requireUser(event, ['admin'])
  else if (!isLocal(event)) throw createError({ statusCode: 403, statusMessage: 'Not allowed.' })
  const { key, model } = await body(event, z.object({ key: z.string().max(300), model: z.string().max(100).optional() }).strict())
  const cfg = useConfig()
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 15000)
  try {
    const res = await fetch(cfg.LLM_BASE_URL.replace(/\/$/, '') + '/chat/completions', { method: 'POST', signal: ctrl.signal,
      headers: { 'Authorization': `Bearer ${key || cfg.LLM_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: model || cfg.LLM_MODEL, max_completion_tokens: 200, messages: [{ role: 'user', content: 'ping' }] }) })
    return res.ok ? { ok: true, message: 'Key works.' } : { ok: false, message: `Key test failed (${res.status}).` }
  } catch {
    return { ok: false, message: 'The AI service could not be reached.' }
  } finally { clearTimeout(t) }
})
