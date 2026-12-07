import { createError, defineEventHandler } from 'h3'
import { useDb } from '../../../utils/app'
import { requireUser } from '../../../utils/auth'
import { query } from '../../../utils/http'
import { defaultAsOf, recost } from '../../../utils/recost'
import { recostQuerySchema } from '../../../utils/schemas'

export default defineEventHandler((event) => {
  requireUser(event, ['procurement', 'item_manager', 'admin'])
  const product = String(event.context.params?.id || '')
  if (!/^\d{1,18}$/.test(product)) throw createError({ statusCode: 404, statusMessage: 'Product not found.' })
  const q = query(event, recostQuerySchema)
  const rc = recost(useDb(), product.replace(/^0+/, ''), q.asOf || defaultAsOf(product), q.includePending === '1')
  if (!rc) throw createError({ statusCode: 404, statusMessage: 'Product not found.' })
  return rc
})
