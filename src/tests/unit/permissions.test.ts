import { describe, expect, it } from 'vitest'
import { createSubmission, decide, supplierHistory, WorkflowError } from '../../server/utils/prices'
import { freshDb, HARMONI, HOCHI, user } from '../helpers'

const sub = { material: '100009', price: '13.0000', currency: 'MYR', per: 1, effectiveDate: '2027-01-01', reason: 'Nickel surcharge up' }
const opts = { largePct: 30, today: '2026-12-07' }

describe('role permissions', () => {
  it('a supplier can only submit for items it supplies', async () => {
    const db = await freshDb()
    const other = user(db, 'supplier', HOCHI)
    expect(() => createSubmission(db, other, sub, opts)).toThrowError(WorkflowError)
  })
  it('a supplier never sees another supplier\'s submissions', async () => {
    const db = await freshDb()
    const a = user(db, 'supplier', HARMONI)
    const b = user(db, 'supplier', HOCHI)
    createSubmission(db, a, sub, opts)
    expect(supplierHistory(db, a)).toHaveLength(1)
    expect(supplierHistory(db, b)).toHaveLength(0)
  })
  it('only item managers (or admins) decide; suppliers and procurement cannot', async () => {
    const db = await freshDb()
    const a = user(db, 'supplier', HARMONI)
    const s = createSubmission(db, a, sub, opts)
    for (const role of ['supplier', 'procurement'] as const) {
      const u = role === 'supplier' ? a : user(db, role)
      expect(() => decide(db, u, s.id, true, '')).toThrowError(/Only item managers/)
    }
    expect(() => decide(db, user(db, 'item_manager'), s.id, true, '')).not.toThrow()
  })
  it('non-supplier accounts cannot submit prices', async () => {
    const db = await freshDb()
    expect(() => createSubmission(db, user(db, 'admin'), sub, opts)).toThrowError(/Only supplier accounts/)
  })
})
