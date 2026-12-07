import { createError, defineEventHandler } from 'h3'
import { useConfig, useDb } from '../../../../utils/app'
import { explain, facts } from '../../../../utils/ai'
import { requireUser } from '../../../../utils/auth'
import { query } from '../../../../utils/http'
import { defaultAsOf, recost } from '../../../../utils/recost'
import { recostQuerySchema } from '../../../../utils/schemas'

export default defineEventHandler(async (event) => {
  const user = requireUser(event, ['procurement', 'item_manager', 'admin'])
  const product = String(event.context.params?.id || '').replace(/^0+/, '')
  if (!/^\d{1,18}$/.test(product)) throw createError({ statusCode: 404, statusMessage: 'Product not found.' })
  const q = query(event, recostQuerySchema)
  const db = useDb()
  const rc = recost(db, product, q.asOf || defaultAsOf(product), q.includePending === '1')
  if (!rc) throw createError({ statusCode: 404, statusMessage: 'Product not found.' })
  const f = facts(rc)
  const r = await explain(db, useConfig(), f, user.id)
  return { ...r, facts: f }
})
