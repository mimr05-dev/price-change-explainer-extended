import Decimal from 'decimal.js'
import { describe, expect, it } from 'vitest'
import { createSubmission, decide } from '../../server/utils/prices'
import { recost } from '../../server/utils/recost'
import { freshDb, HOCHI, user } from '../helpers'

describe('re-costing', () => {
  it('reproduces today\'s SAP costed BOM before any submission (every line and total)', async () => {
    const db = await freshDb()
    const run = db.prepare('SELECT recost_ok FROM import_runs ORDER BY id DESC').get() as { recost_ok: number }
    expect(run.recost_ok).toBe(1)
    for (const p of ['200001', '200003', '200006']) {
      const rc = recost(db, p, '2026-12-01', false)!
      expect(rc.reproducesSap).toBe(true)
      expect(rc.recosted).toBe(rc.sap)
      expect(rc.items.every(i => i.recosted === i.sap)).toBe(true)
    }
  })

  it('applies an approved price from its effective date, with the right contribution', async () => {
    const db = await freshDb()
    const sup = user(db, 'supplier', HOCHI)
    const mgr = user(db, 'item_manager')
    const s = createSubmission(db, sup, { material: '100023', price: '4.2000', currency: 'USD', per: 1, effectiveDate: '2027-01-01',
      reason: 'Import duty on motors up' }, { largePct: 30, today: '2026-12-07' })
    // a pending price is not used unless asked
    expect(recost(db, '200006', '2027-01-01', false)!.changeVsSap).toBe(0)
    expect(recost(db, '200006', '2027-01-01', true)!.changeVsSap).not.toBe(0)
    decide(db, mgr, s.id, true, '')
    const before = recost(db, '200006', '2026-12-31', false)!
    expect(before.changeVsSap).toBe(0) // the price has not started yet
    const rc = recost(db, '200006', '2027-01-01', false)!
    const motor = rc.items.find(i => i.component === '100023')!
    // one supplier and qty 1, so the new MYR value is the USD price x the latest USD rate in TCURR
    expect(motor.recosted).toBe(new Decimal('4.2').mul('4.28').toNumber())
    expect(motor.submissions[0].id).toBe(s.id)
    expect(motor.submissions[0].effectMyr).toBeCloseTo(motor.changeVsSap - motor.otherMyr, 4)
    expect(rc.changeVsSap).toBeCloseTo(motor.changeVsSap, 4)
    expect(rc.items[0].component).toBe('100023') // the largest change comes first
  })
})
