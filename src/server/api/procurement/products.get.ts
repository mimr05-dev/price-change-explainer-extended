import { defineEventHandler } from 'h3'
import { useDb } from '../../utils/app'
import { requireUser } from '../../utils/auth'
import { products } from '../../utils/recost'

export default defineEventHandler((event) => {
  requireUser(event, ['procurement', 'item_manager', 'admin'])
  return products(useDb())
})
