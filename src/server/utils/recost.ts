// Procurement view: cost a product again with the submitted prices and compare it with
// 1. today's costed BOM from SAP
// 2. last year's frozen BOM
// All the maths is done here, in code
import type Database from 'better-sqlite3'
import Decimal from 'decimal.js'
import { fxOn, lineValue, unitCost } from '../lib/costing.mjs'
import { fxRows, latestPrice } from './prices'
import { todayBusiness, useDb } from './app'

const EPS = new Decimal('0.00005')
const r4 = (d: Decimal) => d.toDecimalPlaces(4).toNumber()

export interface UsedSubmission {
  id: number, vendor: string, vendorName: string, effective: string, reason: string, status: string,
  oldPrice: string, newPrice: string, currency: string, per: number, effectMyr: number, flagged: boolean,
}

export function products(db: Database.Database) {
  return db.prepare(`SELECT t.product, MAX(c.product_desc) AS description, t.material_cost, t.costing_date,
      o.material_cost AS old_cost, o.costing_date AS old_date
    FROM legacy_product_totals t JOIN legacy_costed_bom c ON c.product = t.product
    LEFT JOIN legacy_old_bom o ON o.product = t.product GROUP BY t.product ORDER BY t.product`).all()
}

export function recost(db: Database.Database, product: string, asOf: string, includePending: boolean) {
  const lines = db.prepare('SELECT * FROM legacy_costed_bom WHERE product = ? ORDER BY item_no').all(product) as
    { item_no: string, component: string, product_desc: string, qty: string, uom: string, unit_cost: string, value: string, source: string }[]
  if (!lines.length) return null
  const total = db.prepare('SELECT * FROM legacy_product_totals WHERE product = ?').get(product) as { material_cost: string, costing_date: string }
  const old = db.prepare('SELECT * FROM legacy_old_bom WHERE product = ?').get(product) as { material_cost: string, costing_date: string, file: string } | undefined
  const oldLines = new Map((db.prepare('SELECT * FROM legacy_old_bom_lines WHERE product = ?').all(product) as
    { component: string, ext_cost: string, row: number }[]).map(l => [l.component, l]))
  const fx = fxRows(db)
  const sapDate = total.costing_date
  const vendorName = new Map((db.prepare('SELECT vendor, name FROM legacy_vendors').all() as { vendor: string, name: string }[])
    .map(v => [v.vendor, v.name]))
  const descOf = new Map((db.prepare('SELECT material, description FROM legacy_materials').all() as { material: string, description: string }[])
    .map(m => [m.material, m.description]))

  const items = []
  const used: Record<number, UsedSubmission> = {}
  let reproOk = true
  for (const l of lines) {
    // suppliers SAP counts for this item on the date asked for
    const vendors = (db.prepare(`SELECT DISTINCT vendor FROM legacy_prices WHERE material = ? AND valid_from <= ? AND valid_to >= ?`)
      .all(l.component, asOf, asOf) as { vendor: string }[]).map(v => v.vendor)
    const sapVendors = (db.prepare(`SELECT vendor, precise_price, currency, per FROM legacy_prices
      WHERE material = ? AND valid_from <= ? AND valid_to >= ?`).all(l.component, sapDate, sapDate)) as
      { vendor: string, precise_price: string, currency: string, per: string }[]
    // step 1 : get today's SAP figure from the imported prices, it must match before anything is applied
    const sapUnit = unitCost(sapVendors.map(v => ({ price: v.precise_price, per: v.per, rate: fxOn(fx, v.currency, sapDate) })))
    if (!sapUnit || !sapUnit.eq(l.unit_cost)) reproOk = false
    // step 2 : cost again with the submitted prices valid on asOf
    const offers = []
    const subs: UsedSubmission[] = []
    for (const v of vendors) {
      const p = latestPrice(db, v, l.component, asOf, { includePending })
      if (!p) continue
      const rate = fxOn(fx, p.currency, asOf)
      offers.push({ price: p.price, per: p.per, rate, vendor: v, p })
    }
    const newUnit = unitCost(offers) ?? new Decimal(l.unit_cost)
    const newValue = lineValue(l.qty, newUnit)
    const n = offers.length
    for (const o of offers) {
      if (o.p.source !== 'submission' || !o.p.submissionId) continue
      const s = db.prepare('SELECT * FROM submissions WHERE id = ?').get(o.p.submissionId) as Record<string, string | number>
      const sap = sapVendors.find(v => v.vendor === o.vendor)
      const before = sap ? new Decimal(sap.precise_price).div(sap.per).mul(fxOn(fx, sap.currency, asOf)) : new Decimal(0)
      const after = new Decimal(o.p.price).div(o.p.per).mul(o.rate)
      const effect = after.minus(before).mul(l.qty).div(n)
      const u: UsedSubmission = {
        id: Number(s.id), vendor: o.vendor, vendorName: vendorName.get(o.vendor) ?? `vendor ${o.vendor} (not in SAP)`,
        effective: String(s.effective_date), reason: String(s.reason), status: String(s.status),
        oldPrice: sap ? `${sap.currency} ${new Decimal(sap.precise_price).toFixed(4)} per ${Number(sap.per)}` : 'none',
        newPrice: `${s.currency} ${new Decimal(String(s.price)).toFixed(4)} per ${s.per}`, currency: String(s.currency),
        per: Number(s.per), effectMyr: r4(effect), flagged: !!Number(s.flagged_large),
      }
      subs.push(u)
      used[u.id] = u
    }
    const sapValue = new Decimal(l.value)
    const oldL = oldLines.get(l.component)
    const oldValue = oldL?.ext_cost ? new Decimal(oldL.ext_cost) : null
    const dSap = newValue.minus(sapValue)
    const subEffect = subs.reduce((a, s) => a.plus(s.effectMyr), new Decimal(0))
    items.push({
      itemNo: l.item_no, component: l.component, description: descOf.get(l.component) ?? l.component, qty: l.qty, uom: l.uom,
      lastYear: oldValue ? r4(oldValue) : null, sap: r4(sapValue), recosted: r4(newValue),
      changeVsSap: r4(dSap), changeVsLastYear: oldValue ? r4(newValue.minus(oldValue)) : null,
      direction: dSap.gt(EPS) ? 'up' : dSap.lt(EPS.neg()) ? 'down' : 'same',
      submissions: subs,
      // anything the submissions do not explain (exchange rate on asOf, rounding) is shown, not hidden
      otherMyr: r4(dSap.minus(subEffect)),
      sources: { sap: l.source, lastYear: oldL ? `${old?.file} row ${oldL.row}` : null },
    })
  }
  const sapTotal = new Decimal(total.material_cost)
  const newTotal = items.reduce((a, i) => a.plus(i.recosted), new Decimal(0))
  const oldTotal = old?.material_cost ? new Decimal(old.material_cost) : null
  const dTotal = newTotal.minus(sapTotal)
  for (const i of items) (i as Record<string, unknown>).shareOfChange = dTotal.abs().gt(EPS) ? r4(new Decimal(i.changeVsSap).div(dTotal).mul(100)) : null
  items.sort((a, b) => Math.abs(b.changeVsSap) - Math.abs(a.changeVsSap))
  return {
    product, description: lines[0]!.product_desc, asOf, includePending, sapCostingDate: sapDate,
    lastYearDate: old?.costing_date ?? null, lastYearFile: old?.file ?? null,
    lastYear: oldTotal ? r4(oldTotal) : null, sap: r4(sapTotal), recosted: r4(newTotal),
    changeVsSap: r4(dTotal), changeVsSapPct: r4(dTotal.div(sapTotal).mul(100)),
    sapVsLastYear: oldTotal ? r4(sapTotal.minus(oldTotal)) : null,
    changeVsLastYear: oldTotal ? r4(newTotal.minus(oldTotal)) : null,
    reproducesSap: reproOk, itemsUp: items.filter(i => i.direction === 'up').length,
    itemsDown: items.filter(i => i.direction === 'down').length, items, submissions: Object.values(used),
  }
}

// The default 'prices effective on' date: the latest submitted effective date of this product, or today
export function defaultAsOf(product: string) {
  const db = useDb()
  const r = db.prepare(`SELECT MAX(s.effective_date) AS d FROM submissions s JOIN legacy_costed_bom c ON c.component = s.material
    WHERE c.product = ? AND s.status IN ('approved','pending')`).get(product) as { d: string | null }
  const today = todayBusiness()
  return r.d && r.d > today ? r.d : today
}

