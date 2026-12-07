import { defineEventHandler, getQuery } from 'h3'
import { useDb } from '../../utils/app'
import { requireUser } from '../../utils/auth'
import { queue } from '../../utils/prices'

export default defineEventHandler((event) => {
  requireUser(event, ['item_manager', 'admin'])
  const status = String(getQuery(event).status || 'pending')
  return queue(useDb(), ['pending', 'approved', 'rejected'].includes(status) ? status : 'pending')
})
