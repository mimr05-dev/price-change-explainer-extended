import { describe, expect, it } from 'vitest'
import { submissionSchema, userCreateSchema } from '../../server/utils/schemas'

const ok = { material: '100009', price: '12.3456', currency: 'MYR', per: 1, effectiveDate: '2027-01-01', reason: 'Copper price up 8%' }

describe('price validation', () => {
  it('accepts a correct submission', () => expect(submissionSchema.safeParse(ok).success).toBe(true))
  it.each([
    [{ price: '0' }, 'more than zero'], [{ price: '12.34567' }, 'up to 4 decimals'], [{ price: '1e3' }, 'up to 4 decimals'],
    [{ price: '-5' }, 'up to 4 decimals'], [{ currency: 'GBP' }, 'currency'], [{ per: 10 }, '1, 100 or 1000'],
    [{ effectiveDate: '2027-13-45' }, 'not a real date'], [{ reason: '   ' }, 'reason'], [{ reason: 'x'.repeat(501) }, 'under 500'],
    [{ material: 'abc' }, 'Choose an item'],
  ])('rejects %o', (patch, msg) => {
    const r = submissionSchema.safeParse({ ...ok, ...patch })
    expect(r.success).toBe(false)
    expect(JSON.stringify(r.error!.issues)).toContain(msg)
  })
  it('rejects unknown fields (no mass assignment, e.g. status or vendor)', () => {
    expect(submissionSchema.safeParse({ ...ok, status: 'approved' }).success).toBe(false)
    expect(submissionSchema.safeParse({ ...ok, vendor: '100001' }).success).toBe(false)
  })
  it('needs a strong initial password for new accounts', () => {
    expect(userCreateSchema.safeParse({ email: 'a@b.my', name: 'Ali', role: 'admin', password: 'short' }).success).toBe(false)
  })
})
