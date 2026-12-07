// Readers for the SAP downloads in the exports folder (read only)
// The files are messy: cp1252, separated by ';', page headers repeated, subtotal lines,
// comma decimals with the minus sign at the end, dd.mm.yyyy dates, 18 digit numbers,
// and TCURR keeps the date as 99999999 minus the date
import fs from 'node:fs'
import path from 'node:path'
import Decimal from 'decimal.js'

export const FILES = {
  bom: 'SAP_EXPORT_BOM.csv',
  costed: 'SAP_EXPORT_COSTED_BOM.csv',
  prices: 'SAP_EXPORT_PRICE_CONDITIONS.csv',
  mara: 'SE16_MARA.txt',
  lfa1: 'SE16_LFA1.txt',
  tcurr: 'SE16_TCURR.txt',
}
const MAX_BYTES = 20 * 1024 * 1024

export function readText(file) {
  const st = fs.statSync(file)
  if (st.size > MAX_BYTES) throw new Error(`${path.basename(file)} is larger than 20 MB`)
  if (!/\.(csv|txt)$/i.test(file)) throw new Error(`${path.basename(file)}: file type not accepted`)
  return new TextDecoder('windows-1252').decode(fs.readFileSync(file))
}

export function sapNumber(text) {
  let s = (text || '').trim()
  if (!s) return new Decimal(0)
  const neg = s.endsWith('-')
  if (neg) s = s.slice(0, -1)
  const d = new Decimal(s.replaceAll('.', '').replace(',', '.'))
  return neg ? d.neg() : d
}

export function sapDate(text) {
  const s = (text || '').trim()
  if (/^\d{8}$/.test(s)) return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}`
  const [d, m, y] = s.split('.')
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
}

export const shortId = s => (s || '').trim().replace(/^0+/, '') || '0'

function dataRows(text, headerFirst) {
  const out = []
  text.split(/\r?\n/).forEach((line, i) => {
    const f = line.split(';').map(x => x.trim())
    const first = f[0]
    if (!first || first.startsWith('*') || first.startsWith('-') || first === headerFirst) return
    if (!/^\d/.test(first)) return
    out.push({ no: i + 1, f })
  })
  return out
}

export function readCostedBom(dir) {
  const text = readText(path.join(dir, FILES.costed))
  const m = text.match(/Costing date:\s*(\d{2}\.\d{2}\.\d{4})/)
  const costingDate = m ? sapDate(m[1]) : null
  const lines = dataRows(text, 'Product').map(({ no, f }) => ({
    product: shortId(f[0]), productDesc: f[1], itemNo: f[2], component: shortId(f[3]), componentDesc: f[4],
    qty: sapNumber(f[5]), uom: f[6], unitCost: sapNumber(f[7]), value: sapNumber(f[8]), currency: f[9],
    source: `${FILES.costed}:${no}`,
  }))
  const totals = {}
  for (const line of text.split(/\r?\n/)) {
    const f = line.split(';')
    if (f[0].trim() === '*' && line.includes('Material cost')) {
      const label = f.find(x => x.includes('Material cost'))
      totals[shortId(label.split('Material cost')[1].replace(/[:\s]/g, ''))] = sapNumber(f[8])
    }
  }
  return { lines, totals, costingDate }
}

export function readPriceConditions(dir) {
  return dataRows(readText(path.join(dir, FILES.prices)), 'Vendor').map(({ no, f }) => ({
    vendor: shortId(f[0]), vendorName: f[1], material: shortId(f[2]), materialDesc: f[3], price: sapNumber(f[4]),
    currency: f[5], per: sapNumber(f[6]), uom: f[7], validFrom: sapDate(f[8]), validTo: sapDate(f[9]),
    source: `${FILES.prices}:${no}`,
  }))
}

function se16(file) {
  let header = null
  const out = []
  for (const line of readText(file).split(/\r?\n/)) {
    if (!line.includes('\t')) continue
    const f = line.split('\t').map(x => x.trim())
    if (!header) { header = f; continue }
    out.push(Object.fromEntries(header.map((h, i) => [h, f[i] ?? ''])))
  }
  return out
}

export function readVendors(dir) {
  return se16(path.join(dir, FILES.lfa1)).map(r => ({
    vendor: shortId(r.LIFNR), name: r.NAME1, country: r.LAND1, city: r.ORT01, currency: r.WAERS,
  }))
}

export function readMaterials(dir) {
  return se16(path.join(dir, FILES.mara)).map(r => ({
    material: shortId(r.MATNR), mtype: r.MTART, mgroup: r.MATKL, description: r.MAKTX, uom: r.MEINS,
  }))
}

export function readFx(dir) {
  return se16(path.join(dir, FILES.tcurr)).map((r) => {
    const real = String(99999999 - Number(r.GDATU))
    return {
      currency: r.FCURR,
      validFrom: `${real.slice(0, 4)}-${real.slice(4, 6)}-${real.slice(6)}`,
      rate: new Decimal(r.UKURS).mul(r.TFACT || 1).div(r.FFACT || 1),
    }
  })
}

export function fxOn(rates, currency, on) {
  if (currency === 'MYR') return new Decimal(1)
  const c = rates.filter(r => r.currency === currency && r.validFrom <= on)
  if (!c.length) throw new Error(`no ${currency} rate valid on ${on}`)
  return c.reduce((a, b) => (a.validFrom > b.validFrom ? a : b)).rate
}
