import { describe, expect, it } from 'vitest'
import { createSubmission, decide, latestPrice, queue, sapExport } from '../../server/utils/prices'
import { freshDb, HARMONI, HOCHI, user } from '../helpers'

const opts = { largePct: 30, today: '2026-12-07' }
const base = { material: '100009', currency: 'MYR', per: 1, effectiveDate: '2027-01-01', reason: 'Nickel surcharge up 9%' }

describe('approval flow', () => {
  it('pending -> approved -> takes effect on its date; history kept', async () => {
    const db = await freshDb()
    const sup = user(db, 'supplier', HARMONI)
    const mgr = user(db, 'item_manager')
    const s = createSubmission(db, sup, { ...base, price: '13.9500' }, opts)
    expect(queue(db)).toHaveLength(1)
    expect(latestPrice(db, HARMONI, '100009', '2027-01-01')!.source).toBe('sap')
    decide(db, mgr, s.id, true, 'checked against nickel index')
    expect(latestPrice(db, HARMONI, '100009', '2026-12-31')!.source).toBe('sap')
    const p = latestPrice(db, HARMONI, '100009', '2027-01-01')!
    expect(p).toMatchObject({ source: 'submission', price: '13.9500', reason: 'Nickel surcharge up 9%' })
    expect(() => decide(db, mgr, s.id, false, 'too late now')).toThrowError(/already approved/)
    const csv = sapExport(db, true).csv
    expect(csv).toContain('0000100006;HARMONI INDUSTRIAL SDN BHD;000000000000100009')
    expect(csv).toContain('13,9500;MYR;1;01.01.2027')
  })
  it('reject needs a reason; rejected submissions stay in history and free the date', async () => {
    const db = await freshDb()
    const sup = user(db, 'supplier', HARMONI)
    const mgr = user(db, 'item_manager')
    const s = createSubmission(db, sup, { ...base, price: '13.9500' }, opts)
    expect(() => decide(db, mgr, s.id, false, '')).toThrowError(/reason for rejecting/)
    decide(db, mgr, s.id, false, 'Reason too vague')
    const again = createSubmission(db, sup, { ...base, price: '13.5000' }, opts)
    expect(again.id).toBeGreaterThan(s.id)
    expect(db.prepare('SELECT COUNT(*) AS n FROM submissions').get()).toEqual({ n: 2 })
  })
  it('prevents double submissions for the same item and date', async () => {
    const db = await freshDb()
    const sup = user(db, 'supplier', HARMONI)
    createSubmission(db, sup, { ...base, price: '13.9500' }, opts)
    expect(() => createSubmission(db, sup, { ...base, price: '13.9500' }, opts)).toThrowError(/already a pending or approved/)
  })
  it('flags a change above the limit for the item manager', async () => {
    const db = await freshDb()
    const sup = user(db, 'supplier', HOCHI)
    const r = createSubmission(db, sup, { material: '100023', price: '5.9000', currency: 'USD', per: 1, effectiveDate: '2027-01-01',
      reason: 'Copper winding cost up' }, opts)
    expect(r.flagged).toBe(true)
    expect(r.flagNote).toMatch(/above the 30% limit/)
    expect((queue(db)[0] as { flagged_large: number }).flagged_large).toBe(1)
  })
  it('rejects past effective dates', async () => {
    const db = await freshDb()
    const sup = user(db, 'supplier', HARMONI)
    expect(() => createSubmission(db, sup, { ...base, price: '13', effectiveDate: '2026-01-01' }, opts)).toThrowError(/past/)
  })
  it('the audit trail cannot be changed or deleted', async () => {
    const db = await freshDb()
    expect(() => db.prepare("UPDATE audit_log SET action = 'x'").run()).toThrowError(/append-only/)
    expect(() => db.prepare('DELETE FROM audit_log').run()).toThrowError(/append-only/)
  })
})
