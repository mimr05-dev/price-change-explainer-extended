// The signed in supplier's own items with the latest price. The vendor comes from the session, never from the request
import { defineEventHandler } from 'h3'
import { todayBusiness, useDb } from '../../utils/app'
import { requireUser } from '../../utils/auth'
import { itemsOfSupplier, latestPrice } from '../../utils/prices'

export default defineEventHandler((event) => {
  const user = requireUser(event, ['supplier'])
  const db = useDb()
  const today = todayBusiness()
  return itemsOfSupplier(db, user.vendor!).map(i => ({ ...i, latest: latestPrice(db, user.vendor!, i.material, '9999-12-31') }))
    .map(i => ({ ...i, today }))
})
