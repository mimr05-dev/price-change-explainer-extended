// Import job: copy items, suppliers, BOMs, cost data and last year's BOMs from the exported files into our own database
// It only reads the legacy files. It is safe to run again, it replaces the legacy_* tables in one transaction
// Unknown suppliers and items are flagged, not dropped
import fs from 'node:fs'
import path from 'node:path'
import Decimal from 'decimal.js'
import * as sap from './legacy-sap.mjs'
import * as xl from './legacy-xlsx.mjs'
import { fxOn, lineValue, unitCost } from './costing.mjs'

function findDir(base, names) {
  for (const n of names) if (fs.existsSync(path.join(base, n))) return path.join(base, n)
  return path.join(base, names[0])
}

/**
 * @param {import('better-sqlite3').Database} db
 * @param {{ exportsDir: string, companyDir: string, actor?: { id: number, email: string } | null }} opts
 */
export async function runImport(db, { exportsDir, companyDir, actor = null }) {
  const started = new Date().toISOString()
  const runId = db.prepare('INSERT INTO import_runs (started_at, exports_dir, company_dir) VALUES (?, ?, ?)')
    .run(started, exportsDir, companyDir).lastInsertRowid
  const issues = []
  const issue = (kind, detail) => issues.push({ kind, detail })
  try {
    const { lines: costed, totals, costingDate } = sap.readCostedBom(exportsDir)
    const conditions = sap.readPriceConditions(exportsDir)
    const vendors = sap.readVendors(exportsDir)
    const materials = sap.readMaterials(exportsDir)
    const fx = sap.readFx(exportsDir)
    const vendorIds = new Set(vendors.map(v => v.vendor))
    const materialIds = new Set(materials.map(m => m.material))
    const match = xl.makeMatcher(vendors)

    // the price lists give the 4 decimal prices (the SAP list shows 2) and flag unknown suppliers
    const precise = new Map()
    const plDir = findDir(companyDir, ['price_lists'])
    for (const f of fs.existsSync(plDir) ? fs.readdirSync(plDir).filter(n => n.endsWith('.xlsx') && !n.startsWith('~$')) : []) {
      try {
        for (const row of await xl.readPriceList(path.join(plDir, f))) {
          const v = match(row.supplierRaw)
          if (!v) { issue('unknown_supplier', `${row.source}: '${row.supplierRaw}' is not a vendor in SAP`); continue }
          if (row.material && !materialIds.has(row.material)) issue('unknown_item', `${row.source}: item ${row.material} is not in SAP`)
          if (row.price) precise.set(`${v.vendor}|${row.material}|${row.effective}`, row.price)
        }
      } catch (e) { issue('unreadable_file', `${f}: ${e.message}`) }
    }
    for (const c of conditions) {
      if (!vendorIds.has(c.vendor)) issue('unknown_supplier', `${c.source}: vendor ${c.vendor} not in LFA1`)
      if (!materialIds.has(c.material)) issue('unknown_item', `${c.source}: material ${c.material} not in MARA`)
      const p = precise.get(`${c.vendor}|${c.material}|${c.validFrom}`)
      c.precise = p && p.minus(c.price).abs().lte('0.005') ? p : c.price
    }

    const oldBoms = []
    const obDir = findDir(companyDir, ['Old Product Bom', 'old_product_bom'])
    for (const f of fs.existsSync(obDir) ? fs.readdirSync(obDir).filter(n => n.endsWith('.xlsx') && !n.startsWith('~$')) : []) {
      try { oldBoms.push(await xl.readOldBom(path.join(obDir, f))) } catch (e) { issue('unreadable_file', `${f}: ${e.message}`) }
    }

    // costing check: our rule must give the same figures as SAP's costed BOM before any submission is applied
    const fxRows = fx.map(r => ({ currency: r.currency, valid_from: r.validFrom, rate: r.rate.toString() }))
    let mismatches = 0
    for (const l of costed) {
      const offers = conditions.filter(c => c.material === l.component && c.validFrom <= costingDate && costingDate <= c.validTo)
        .map(c => ({ price: c.precise, per: c.per, rate: fxOn(fxRows, c.currency, costingDate) }))
      const u = unitCost(offers)
      if (!u || !u.eq(l.unitCost) || !lineValue(l.qty, u).eq(l.value)) {
        mismatches++
        issue('recost_mismatch', `${l.source}: SAP ${l.unitCost} ours ${u}`)
      }
    }

    db.transaction(() => {
      for (const t of ['legacy_vendors', 'legacy_materials', 'legacy_costed_bom', 'legacy_product_totals', 'legacy_prices',
        'legacy_fx', 'legacy_old_bom', 'legacy_old_bom_lines']) db.prepare(`DELETE FROM ${t}`).run()
      const iv = db.prepare('INSERT INTO legacy_vendors VALUES (?, ?, ?, ?, ?)')
      vendors.forEach(v => iv.run(v.vendor, v.name, v.country, v.city, v.currency))
      const im = db.prepare('INSERT INTO legacy_materials VALUES (?, ?, ?, ?, ?)')
      materials.forEach(m => im.run(m.material, m.mtype, m.mgroup, m.description, m.uom))
      const ic = db.prepare('INSERT INTO legacy_costed_bom VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      costed.forEach(l => ic.run(l.product, l.productDesc, l.itemNo, l.component, l.qty.toString(), l.uom,
        l.unitCost.toString(), l.value.toString(), l.source))
      const it = db.prepare('INSERT INTO legacy_product_totals VALUES (?, ?, ?)')
      Object.entries(totals).forEach(([p, t]) => it.run(p, t.toString(), costingDate))
      const ip = db.prepare('INSERT OR REPLACE INTO legacy_prices VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      conditions.forEach(c => ip.run(c.vendor, c.material, c.price.toString(), c.precise.toString(), c.currency,
        c.per.toString(), c.uom, c.validFrom, c.validTo, c.source))
      const ifx = db.prepare('INSERT OR REPLACE INTO legacy_fx VALUES (?, ?, ?)')
      fx.forEach(r => ifx.run(r.currency, r.validFrom, r.rate.toString()))
      const io = db.prepare('INSERT OR REPLACE INTO legacy_old_bom VALUES (?, ?, ?, ?, ?)')
      const iol = db.prepare('INSERT OR REPLACE INTO legacy_old_bom_lines VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      for (const b of oldBoms) {
        io.run(b.product, b.productDesc, b.costingDate, b.materialCost?.toString() ?? null, b.file)
        b.lines.forEach(l => iol.run(b.product, l.component, l.itemNo, l.description, l.qty.toString(),
          l.unitCost?.toString() ?? null, l.extCost?.toString() ?? null, l.row))
      }
      // supplier accounts whose vendor is no longer in SAP
      for (const u of db.prepare("SELECT email, vendor FROM users WHERE role = 'supplier'").all()) {
        if (!vendorIds.has(u.vendor)) issue('unknown_supplier', `account ${u.email}: vendor ${u.vendor} is not in SAP`)
      }
      const ii = db.prepare('INSERT INTO import_issues (run_id, kind, detail) VALUES (?, ?, ?)')
      issues.forEach(i => ii.run(runId, i.kind, i.detail))
      const summary = {
        products: Object.keys(totals).length, bomLines: costed.length, priceConditions: conditions.length,
        vendors: vendors.length, materials: materials.length, oldBoms: oldBoms.length, issues: issues.length,
        recostMismatches: mismatches,
      }
      db.prepare('UPDATE import_runs SET finished_at = ?, ok = 1, costing_date = ?, recost_ok = ?, summary = ? WHERE id = ?')
        .run(new Date().toISOString(), costingDate, mismatches === 0 ? 1 : 0, JSON.stringify(summary), runId)
      db.prepare(`INSERT INTO audit_log (at, actor_id, actor_email, action, entity, entity_id, new_value)
        VALUES (?, ?, ?, 'import', 'import_run', ?, ?)`)
        .run(new Date().toISOString(), actor?.id ?? null, actor?.email ?? 'system', String(runId), JSON.stringify(summary))
    })()
    return { runId, ok: true, recostOk: mismatches === 0, issues }
  } catch (e) {
    db.prepare('UPDATE import_runs SET finished_at = ?, ok = 0, summary = ? WHERE id = ?')
      .run(new Date().toISOString(), JSON.stringify({ error: e.message }), runId)
    return { runId, ok: false, error: e.message, issues }
  }
}

export function latestImport(db) {
  return db.prepare('SELECT * FROM import_runs WHERE ok = 1 ORDER BY id DESC LIMIT 1').get() || null
}

export { Decimal }
