// The approved prices as a file for the item manager to enter in SAP, because we cannot write to SAP
import { defineEventHandler, getQuery, setResponseHeader } from 'h3'
import { audit, useDb } from '../../utils/app'
import { requireUser } from '../../utils/auth'
import { sapExport } from '../../utils/prices'

export default defineEventHandler((event) => {
  requireUser(event, ['item_manager', 'admin'])
  const onlyNew = getQuery(event).all !== '1'
  const db = useDb()
  const { csv, ids } = sapExport(db, onlyNew)
  if (ids.length && onlyNew) {
    const now = new Date().toISOString()
    const mark = db.prepare('UPDATE submissions SET exported_at = ? WHERE id = ? AND exported_at IS NULL')
    db.transaction(() => ids.forEach(id => mark.run(now, id)))()
  }
  audit(event, { action: 'sap_export', entity: 'submission', newValue: { count: ids.length, ids, onlyNew } })
  setResponseHeader(event, 'Content-Type', 'text/csv; charset=utf-8')
  setResponseHeader(event, 'Content-Disposition', `attachment; filename="SAP_PRICE_UPDATE_${new Date().toISOString().slice(0, 10)}.csv"`)
  return csv
})
