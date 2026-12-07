// Prices: the latest price of a supplier's item, the submission workflow and the SAP export
// Plain functions that take the database, so the tests can call them directly
import type Database from 'better-sqlite3'
import Decimal from 'decimal.js'
import { fxOn } from '../lib/costing.mjs'
import type { SessionUser } from './app'

export interface LatestPrice {
  price: string, currency: string, per: number, effective: string,
  source: 'sap' | 'submission', submissionId?: number, reason?: string | null
}

export class WorkflowError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

export function fxRows(db: Database.Database) {
  return db.prepare('SELECT currency, valid_from, rate FROM legacy_fx').all() as { currency: string, valid_from: string, rate: string }[]
}

// An approved submission counts from its effective date (Malaysia time). Until SAP is updated from the export,
// it is newer than SAP's price, so it wins when its date is the same or later
export function latestPrice(db: Database.Database, vendor: string, material: string, asOf: string,
  { includePending = false } = {}): LatestPrice | null {
  const sap = db.prepare(`SELECT precise_price AS price, currency, per, valid_from FROM legacy_prices
    WHERE vendor = ? AND material = ? AND valid_from <= ? AND valid_to >= ? ORDER BY valid_from DESC LIMIT 1`)
    .get(vendor, material, asOf, asOf) as { price: string, currency: string, per: string, valid_from: string } | undefined
  const statuses = includePending ? "('approved','pending')" : "('approved')"
  const sub = db.prepare(`SELECT id, price, currency, per, effective_date, reason FROM submissions
    WHERE vendor = ? AND material = ? AND status IN ${statuses} AND effective_date <= ?
    ORDER BY effective_date DESC, id DESC LIMIT 1`).get(vendor, material, asOf) as
    { id: number, price: string, currency: string, per: number, effective_date: string, reason: string } | undefined
  if (sub && (!sap || sub.effective_date >= sap.valid_from)) {
    return { price: sub.price, currency: sub.currency, per: sub.per, effective: sub.effective_date, source: 'submission',
      submissionId: sub.id, reason: sub.reason }
  }
  if (sap) return { price: sap.price, currency: sap.currency, per: Number(sap.per), effective: sap.valid_from, source: 'sap' }
  return null
}

export function itemsOfSupplier(db: Database.Database, vendor: string) {
  return db.prepare(`SELECT DISTINCT s.material, COALESCE(m.description, '') AS description, COALESCE(m.uom, 'EA') AS uom
    FROM legacy_prices s LEFT JOIN legacy_materials m ON m.material = s.material
    WHERE s.vendor = ? ORDER BY s.material`).all(vendor) as { material: string, description: string, uom: string }[]
}

export function unitMyr(db: Database.Database, p: { price: string, currency: string, per: number }, on: string) {
  return new Decimal(p.price).div(p.per).mul(fxOn(fxRows(db), p.currency, on))
}

export interface NewSubmission { material: string, price: string, currency: string, per: number, effectiveDate: string, reason: string }

export function createSubmission(db: Database.Database, user: SessionUser, input: NewSubmission, opts: { largePct: number, today: string }) {
  if (user.role !== 'supplier' || !user.vendor) throw new WorkflowError(403, 'Only supplier accounts can submit prices.')
  const allowed = itemsOfSupplier(db, user.vendor).some(i => i.material === input.material)
  if (!allowed) throw new WorkflowError(403, 'You can only submit prices for items you supply.')
  if (input.effectiveDate < opts.today) throw new WorkflowError(400, 'The effective date cannot be in the past.')
  const prev = latestPrice(db, user.vendor, input.material, input.effectiveDate)
  let changePct: string | null = null
  let flagged = 0
  let flagNote: string | null = null
  if (prev) {
    try {
      const before = unitMyr(db, prev, opts.today)
      const after = unitMyr(db, input, opts.today)
      const pct = after.minus(before).div(before).mul(100)
      changePct = pct.toDecimalPlaces(2).toString()
      if (pct.abs().gt(opts.largePct)) {
        flagged = 1
        flagNote = `Change of ${changePct}% is above the ${opts.largePct}% limit`
      }
      if (prev.currency !== input.currency) {
        flagged = 1
        flagNote = (flagNote ? flagNote + '; ' : '') + `currency changed from ${prev.currency} to ${input.currency}`
      }
    } catch {
      flagged = 1
      flagNote = 'Could not compare with the latest price (no exchange rate)'
    }
  } else {
    flagged = 1
    flagNote = 'No earlier price for this supplier and item'
  }
  const now = new Date().toISOString()
  try {
    const id = db.transaction(() => {
      const r = db.prepare(`INSERT INTO submissions (vendor, material, price, currency, per, effective_date, reason,
        previous_price, previous_currency, previous_per, previous_source, change_pct, flagged_large, flag_note, submitted_by, submitted_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(user.vendor, input.material,
        new Decimal(input.price).toFixed(4), input.currency, input.per, input.effectiveDate, input.reason.trim(),
        prev?.price ?? null, prev?.currency ?? null, prev?.per ?? null, prev?.source ?? null, changePct, flagged, flagNote,
        user.id, now)
      return Number(r.lastInsertRowid)
    })()
    return { id, flagged: !!flagged, flagNote, changePct, previous: prev }
  } catch (e) {
    if (String((e as Error).message).includes('UNIQUE')) {
      throw new WorkflowError(409, 'There is already a pending or approved price for this item and date. '
        + 'Wait for the decision, or choose another effective date.')
    }
    throw e
  }
}

export function supplierHistory(db: Database.Database, user: SessionUser) {
  // always filtered by the signed in supplier's own vendor number, never by a value from the request
  return db.prepare(`SELECT s.id, s.material, m.description, s.price, s.currency, s.per, s.effective_date, s.reason, s.status,
      s.change_pct, s.flagged_large, s.submitted_at, s.decided_at, s.decision_note
    FROM submissions s LEFT JOIN legacy_materials m ON m.material = s.material
    WHERE s.vendor = ? ORDER BY s.submitted_at DESC, s.id DESC`).all(user.vendor)
}

export function queue(db: Database.Database, status = 'pending') {
  // in_sap means the item manager entered the price in SAP, the files were imported again and SAP has the same price
  return db.prepare(`SELECT s.*, m.description, v.name AS vendor_name, u.email AS submitted_by_email,
      EXISTS (SELECT 1 FROM legacy_prices p WHERE p.vendor = s.vendor AND p.material = s.material
        AND p.valid_from = s.effective_date AND ABS(CAST(p.price AS REAL) - CAST(s.price AS REAL)) <= 0.005) AS in_sap
    FROM submissions s LEFT JOIN legacy_materials m ON m.material = s.material
    LEFT JOIN legacy_vendors v ON v.vendor = s.vendor JOIN users u ON u.id = s.submitted_by
    WHERE s.status = ? ORDER BY s.flagged_large DESC, s.submitted_at`).all(status)
}

export function decide(db: Database.Database, user: SessionUser, id: number, approve: boolean, note: string) {
  if (user.role !== 'item_manager' && user.role !== 'admin') throw new WorkflowError(403, 'Only item managers decide.')
  const sub = db.prepare('SELECT * FROM submissions WHERE id = ?').get(id) as Record<string, unknown> | undefined
  if (!sub) throw new WorkflowError(404, 'Submission not found.')
  if (sub.status !== 'pending') throw new WorkflowError(409, `This submission was already ${sub.status}.`)
  if (!approve && (!note || note.trim().length < 5)) throw new WorkflowError(400, 'Give a reason for rejecting.')
  const now = new Date().toISOString()
  const status = approve ? 'approved' : 'rejected'
  const r = db.prepare(`UPDATE submissions SET status = ?, decided_by = ?, decided_at = ?, decision_note = ?
    WHERE id = ? AND status = 'pending'`).run(status, user.id, now, note || null, id)
  if (r.changes !== 1) throw new WorkflowError(409, 'This submission was decided by someone else just now.')
  return { ...sub, status, decided_at: now, decision_note: note }
}

const pad = (s: string, n: number) => s.padStart(n, '0')
const sapNum = (d: string) => new Decimal(d).toFixed(4).replace('.', ',')
const sapDate = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`

// The file the item manager uses to enter the approved prices in SAP (ME11/ME12), because we cannot write to SAP
export function sapExport(db: Database.Database, onlyNew: boolean) {
  const rows = db.prepare(`SELECT s.*, v.name AS vendor_name, m.description FROM submissions s
    LEFT JOIN legacy_vendors v ON v.vendor = s.vendor LEFT JOIN legacy_materials m ON m.material = s.material
    WHERE s.status = 'approved' ${onlyNew ? 'AND s.exported_at IS NULL' : ''} ORDER BY s.vendor, s.material, s.effective_date`)
    .all() as Record<string, string>[]
  const lines = ['Vendor;Vendor name;Material;Material description;Net price;Crcy;Per;Valid from;Valid to;Submission;Reason;Approved on']
  for (const r of rows) {
    const reason = String(r.reason).replace(/[;\r\n]/g, ' ')
    const cell = (s: string) => (/^[=+\-@]/.test(s) ? `'${s}` : s) // a cell can never be a formula
    lines.push([pad(r.vendor ?? '', 10), cell(r.vendor_name ?? 'NOT IN SAP'), pad(r.material ?? '', 18), cell(r.description ?? 'NOT IN SAP'),
      sapNum(r.price ?? '0'), r.currency, String(r.per), sapDate(r.effective_date ?? ''), '31.12.9999', `S${r.id}`, cell(reason),
      String(r.decided_at).slice(0, 10)].join(';'))
  }
  return { csv: lines.join('\r\n') + '\r\n', ids: rows.map(r => Number(r.id)) }
}
