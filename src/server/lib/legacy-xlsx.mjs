// Readers for the company's Excel files (read only): item price lists and old product BOM sheets
// The layout is different in each file, so the header row is found by the column names, not by position
import fs from 'node:fs'
import path from 'node:path'
import Decimal from 'decimal.js'
import ExcelJS from 'exceljs'

const MAX_BYTES = 20 * 1024 * 1024
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 }

const PRICE_COLS = {
  date: ['date', 'eff. date', 'eff date', 'effective', 'effective date', 'valid from'],
  supplier: ['supplier', 'supplier name', 'vendor', 'vendor name'],
  currency: ['cur', 'ccy', 'curr', 'currency', 'crcy'],
  per: ['per', 'uom qty', 'price unit', 'price per'],
  price: ['price', 'unit price', 'new price', 'after', 'net price'],
  remark: ['why', 'reason (supplier)', 'supplier remarks', 'remarks', 'reason', 'remark'],
}
const BOM_COLS = {
  item: ['item'], part: ['part no', 'part no.'], desc: ['part description', 'description'], qty: ['qty', 'quantity'],
  supplier: ['supplier', 'vendor'], unitCost: ['unit cost (avg)', 'unit cost'], extCost: ['ext. cost', 'ext cost'],
}

async function openBook(file) {
  const st = fs.statSync(file)
  if (st.size > MAX_BYTES) throw new Error(`${path.basename(file)} is larger than 20 MB`)
  const head = Buffer.alloc(2)
  const fd = fs.openSync(file, 'r')
  fs.readSync(fd, head, 0, 2, 0)
  fs.closeSync(fd)
  if (head.toString('latin1') !== 'PK') throw new Error(`${path.basename(file)} is not a real .xlsx file`)
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.readFile(file)
  return wb
}

// a formula never runs, we use the value Excel saved for it, or the formula as text
function plain(v) {
  if (v === null || v === undefined) return null
  if (v instanceof Date) return v
  if (typeof v === 'object') {
    if ('result' in v) return v.result ?? (v.formula ? `'=${v.formula}` : null)
    if ('formula' in v) return `'=${v.formula}`
    if ('richText' in v) return v.richText.map(t => t.text).join('')
    if ('text' in v) return v.text
    return null
  }
  return v
}

function cellValue(ws, r, c) {
  const cell = ws.getCell(r, c)
  return plain(cell.isMerged ? cell.master.value : cell.value)
}

export function parseDate(v) {
  if (v === null || v === undefined || v === '') return null
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  const s = String(v).trim()
  let m = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})$/) // dd/mm/yyyy
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  }
  m = s.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{2,4})$/)
  if (m && MONTHS[m[2].toLowerCase()]) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])
    return `${y}-${String(MONTHS[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null
}

export function parseDecimal(v) {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null
  if (typeof v === 'number') return new Decimal(String(v))
  let s = String(v).trim().replace(/^[A-Z]{3}\s*/, '').replace(/\s/g, '')
  if (s.includes(',') && !s.includes('.')) s = s.replace(',', '.')
  else s = s.replaceAll(',', '')
  try { return new Decimal(s) } catch { return null }
}

const norm = s => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ')

function findHeader(ws, cols, required) {
  for (let r = 1; r <= Math.min(ws.rowCount, 20); r++) {
    const found = {}
    for (let c = 1; c <= ws.columnCount; c++) {
      const name = norm(cellValue(ws, r, c))
      for (const [k, names] of Object.entries(cols)) if (!(k in found) && names.includes(name)) found[k] = c
    }
    if (required.every(k => k in found)) return { row: r, cols: found }
  }
  return null
}

export async function readPriceList(file) {
  const wb = await openBook(file)
  const out = []
  for (const ws of wb.worksheets) {
    const h = findHeader(ws, PRICE_COLS, ['date', 'supplier', 'price'])
    if (!h) continue
    let material = null
    for (let r = 1; r < h.row && !material; r++) {
      for (let c = 1; c <= ws.columnCount; c++) {
        const v = cellValue(ws, r, c)
        if (typeof v === 'number' && v >= 100000 && v < 1000000) { material = String(Math.trunc(v)); break }
        const m = typeof v === 'string' && v.match(/\b(1\d{5})\b/)
        if (m) { material = m[1]; break }
      }
    }
    if (!material) material = (path.basename(file).match(/_(\d{6})_/) || [])[1] || null
    let last = ''
    for (let r = h.row + 1; r <= ws.rowCount; r++) {
      const get = k => (h.cols[k] ? cellValue(ws, r, h.cols[k]) : null)
      const effective = parseDate(get('date'))
      let supplier = String(get('supplier') ?? '').trim()
      if (supplier) last = supplier
      else if (effective) supplier = last
      if (!effective || !supplier) continue
      const price = parseDecimal(get('price'))
      const per = parseDecimal(get('per'))
      out.push({
        material, supplierRaw: supplier, effective, price, per,
        currency: String(get('currency') ?? '').trim().toUpperCase(),
        remark: String(get('remark') ?? '').trim(),
        source: `${path.basename(file)} / ${ws.name} / row ${r}`,
      })
    }
  }
  return out
}

export async function readOldBom(file) {
  const wb = await openBook(file)
  const ws = wb.worksheets.find(s => s.name.toLowerCase().startsWith('costing')) || wb.worksheets[0]
  const h = findHeader(ws, BOM_COLS, ['part', 'qty', 'supplier'])
  if (!h) throw new Error(`${path.basename(file)}: costing header not found`)
  let product = null, productDesc = '', costingDate = null, materialCost = null
  for (let r = 1; r < h.row; r++) {
    for (let c = 1; c <= ws.columnCount; c++) {
      const label = norm(cellValue(ws, r, c))
      if (label === 'product') {
        const vals = []
        for (let cc = c + 1; cc <= ws.columnCount; cc++) {
          const v = cellValue(ws, r, cc)
          if (v !== null && v !== '') vals.push(v)
        }
        product = vals[0] !== undefined ? String(typeof vals[0] === 'number' ? Math.trunc(vals[0]) : vals[0]).trim() : null
        productDesc = vals[1] ? String(vals[1]).trim() : ''
      }
      if (label.startsWith('costing date')) costingDate = parseDate(cellValue(ws, r, c + 1))
    }
  }
  const lines = []
  for (let r = h.row + 1; r <= ws.rowCount; r++) {
    const first = String(cellValue(ws, r, 1) ?? '').trim()
    if (first.toUpperCase().startsWith('TOTAL MATERIAL')) {
      materialCost = parseDecimal(cellValue(ws, r, h.cols.extCost))
      break
    }
    const partCell = ws.getCell(r, h.cols.part)
    if (partCell.isMerged && partCell.master.address !== partCell.address) continue
    const part = plain(partCell.value)
    if (part === null || part === '') continue
    lines.push({
      itemNo: String(cellValue(ws, r, h.cols.item) ?? ''),
      component: String(typeof part === 'number' ? Math.trunc(part) : part).trim().replace(/^0+/, ''),
      description: String(cellValue(ws, r, h.cols.desc) ?? ''),
      qty: parseDecimal(cellValue(ws, r, h.cols.qty)) ?? new Decimal(0),
      unitCost: parseDecimal(cellValue(ws, r, h.cols.unitCost)),
      extCost: parseDecimal(cellValue(ws, r, h.cols.extCost)),
      row: r,
    })
  }
  if (!product) product = (path.basename(file).match(/_(\d{6})_/) || [])[1]
  return { product, productDesc, costingDate, materialCost, lines, file: path.basename(file) }
}

// ---------- supplier names to SAP vendor numbers ----------
const SUFFIXES = new Set(['SDN', 'BHD', 'CO', 'LTD', 'GMBH', 'INC', 'JSC', 'CORP', 'LIMITED', 'PTE', 'PLC', 'LLC'])
export const normaliseName = n => String(n || '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/)
  .filter(w => w && !SUFFIXES.has(w)).join(' ')

export function makeMatcher(vendors) {
  const byNorm = new Map(vendors.map(v => [normaliseName(v.name), v]))
  return (raw) => {
    const n = normaliseName(raw)
    if (!n) return null
    if (byNorm.has(n)) return byNorm.get(n)
    const starts = [...byNorm.entries()].filter(([k]) => k === n || k.startsWith(n + ' '))
    return starts.length === 1 ? starts[0][1] : null
  }
}
