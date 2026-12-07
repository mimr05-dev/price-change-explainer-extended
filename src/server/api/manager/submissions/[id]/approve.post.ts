import { defineEventHandler } from 'h3'
import { audit, notify, useDb } from '../../../../utils/app'
import { requireUser } from '../../../../utils/auth'
import { body, idParam, workflow } from '../../../../utils/http'
import { decide } from '../../../../utils/prices'
import { decisionSchema } from '../../../../utils/schemas'

export default defineEventHandler(async (event) => {
  const user = requireUser(event, ['item_manager', 'admin'])
  const id = idParam(event)
  const { note } = await body(event, decisionSchema)
  const s = workflow(() => decide(useDb(), user, id, true, note)) as Record<string, unknown>
  audit(event, { action: 'submission_approved', entity: 'submission', entityId: id,
    oldValue: { status: 'pending', previousPrice: s.previous_price, previousCurrency: s.previous_currency },
    newValue: { status: s.status, price: s.price, currency: s.currency, per: s.per, effective: s.effective_date }, reason: note || null })
  audit(event, { action: 'price_changed', entity: 'price', entityId: `${s.vendor}/${s.material}`,
    oldValue: { price: s.previous_price, currency: s.previous_currency, per: s.previous_per, source: s.previous_source },
    newValue: { price: s.price, currency: s.currency, per: s.per, effective: s.effective_date, submission: id }, reason: String(s.reason) })
  const owner = useDb().prepare('SELECT submitted_by FROM submissions WHERE id = ?').get(id) as { submitted_by: number }
  notify({ userId: owner.submitted_by }, `Your price submission S${id} was approved${note ? ': ' + note : '.'}`)
  return { ok: true, id, status: s.status }
})
