import { createError, defineEventHandler, setResponseStatus } from 'h3'
import { createUser } from '../../lib/users.mjs'
import { requestId, useDb } from '../../utils/app'
import { requireUser } from '../../utils/auth'
import { body } from '../../utils/http'
import { userCreateSchema } from '../../utils/schemas'

export default defineEventHandler(async (event) => {
  const admin = requireUser(event, ['admin'])
  const b = await body(event, userCreateSchema)
  const db = useDb()
  if (b.role === 'supplier') {
    if (!b.vendor) throw createError({ statusCode: 400, statusMessage: 'Choose the SAP vendor for a supplier account.' })
  }
  try {
    const id = createUser(db, { ...b, vendor: b.role === 'supplier' ? b.vendor : null, mustChange: true }, admin, requestId(event))
    const known = b.role !== 'supplier' || db.prepare('SELECT 1 FROM legacy_vendors WHERE vendor = ?').get(b.vendor)
    setResponseStatus(event, 201)
    return { id, warning: known ? null : `Vendor ${b.vendor} is not in SAP: the account is flagged until SAP knows it.` }
  } catch (e) {
    const msg = (e as Error).message
    throw createError({ statusCode: 400, statusMessage: msg.includes('UNIQUE') ? 'An account with this email already exists.' : msg })
  }
})
