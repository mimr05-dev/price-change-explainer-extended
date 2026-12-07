import { defineEventHandler } from 'h3'
import { audit, notify, useDb } from '../../../../utils/app'
import { requireUser } from '../../../../utils/auth'
import { body, idParam, workflow } from '../../../../utils/http'
import { decide } from '../../../../utils/prices'
import { rejectSchema } from '../../../../utils/schemas'

export default defineEventHandler(async (event) => {
  const user = requireUser(event, ['item_manager', 'admin'])
  const id = idParam(event)
  const { note } = await body(event, rejectSchema)
  const s = workflow(() => decide(useDb(), user, id, false, note)) as Record<string, unknown>
  audit(event, { action: 'submission_rejected', entity: 'submission', entityId: id,
    oldValue: { status: 'pending', previousPrice: s.previous_price, previousCurrency: s.previous_currency },
    newValue: { status: s.status, price: s.price, currency: s.currency, per: s.per, effective: s.effective_date }, reason: note || null })

  const owner = useDb().prepare('SELECT submitted_by FROM submissions WHERE id = ?').get(id) as { submitted_by: number }
  notify({ userId: owner.submitted_by }, `Your price submission S${id} was rejected${note ? ': ' + note : '.'}`)
  return { ok: true, id, status: s.status }
})
