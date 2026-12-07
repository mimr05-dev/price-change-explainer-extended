// How SAP costs a BOM, worked out from CS03 and the exported files:
// 1. unit cost = average over every supplier price valid on the costing date of
//    (price / price unit) x (MYR for 1 unit of the currency on that date), rounded to 5 decimals
// 2. line value = quantity x unit cost, rounded to 4 decimals
// 3. product cost = sum of the line values
// The import job checks this gives the same figures as SAP_EXPORT_COSTED_BOM.csv before any submission is applied
import Decimal from 'decimal.js'

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_EVEN })

export const D = v => new Decimal(v)

// SAP does this step in floating point and then rounds. To get SAP's figures to the last digit we do the same here,
// then give back an exact Decimal. Everywhere else, prices, rates and results are kept and compared as exact decimals
export function unitCost(offers) {
  if (!offers.length) return null
  const values = offers.map(o => Number(o.price) / Number(o.per) * Number(o.rate))
  const avg = values.reduce((a, b) => a + b, 0) / values.length
  return D(avg.toFixed(5))
}

export const lineValue = (qty, unit) => D((Number(qty) * Number(unit)).toFixed(4))

export function fxOn(fx, currency, on) {
  if (currency === 'MYR') return D(1)
  let best = null
  for (const r of fx) if (r.currency === currency && r.valid_from <= on && (!best || r.valid_from > best.valid_from)) best = r
  if (!best) throw new Error(`no ${currency} rate valid on ${on}`)
  return D(best.rate)
}
