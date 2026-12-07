import { defineEventHandler, setResponseStatus } from 'h3'
import { audit, notify, todayBusiness, useConfig, useDb } from '../../utils/app'
import { requireUser } from '../../utils/auth'
import { body, workflow } from '../../utils/http'
import { createSubmission } from '../../utils/prices'
import { submissionSchema } from '../../utils/schemas'

export default defineEventHandler(async (event) => {
  const user = requireUser(event, ['supplier'])
  const input = await body(event, submissionSchema)
  const r = workflow(() => createSubmission(useDb(), user, input, { largePct: Number(useConfig().LARGE_CHANGE_PCT), today: todayBusiness() }))
  audit(event, { action: 'submission_created', entity: 'submission', entityId: r.id,
    oldValue: r.previous, newValue: { ...input, flagged: r.flagged, changePct: r.changePct }, reason: input.reason })
  notify({ role: 'item_manager' }, `New price submission S${r.id} for item ${input.material}${r.flagged ? ' (flagged: ' + r.flagNote + ')' : ''}.`)
  setResponseStatus(event, 201)
  return r
})
