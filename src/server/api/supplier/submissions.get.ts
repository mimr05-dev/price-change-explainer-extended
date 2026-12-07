import { defineEventHandler } from 'h3'
import { todayBusiness, useDb } from '../../utils/app'
import { requireUser } from '../../utils/auth'
import { supplierHistory } from '../../utils/prices'

export default defineEventHandler((event) => {
  const user = requireUser(event, ['supplier'])
  const today = todayBusiness()
  return (supplierHistory(useDb(), user) as Record<string, string>[]).map(s => ({ ...s,
    state: s.status === 'approved' ? ((s.effective_date ?? '') <= today ? 'approved, in effect' : `approved, takes effect ${s.effective_date}`) : s.status }))
})
