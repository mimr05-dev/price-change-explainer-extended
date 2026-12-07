// Run the import of the legacy export files again (read only, safe to run again)
import { createError, defineEventHandler } from 'h3'
import { runImport } from '../../lib/importer.mjs'
import { useConfig, useDb } from '../../utils/app'
import { requireUser } from '../../utils/auth'

export default defineEventHandler(async (event) => {
  const admin = requireUser(event, ['admin', 'item_manager'])
  const cfg = useConfig()
  const { sampleFolders } = await import('../../lib/demo.mjs')
  const f = cfg.SAMPLE_MODE === '1' ? sampleFolders() : { exports: cfg.EXPORTS_DIR, company: cfg.COMPANY_DIR }
  if (!f.exports || !f.company) throw createError({ statusCode: 400, statusMessage: 'The legacy folders are not set.' })
  const r = await runImport(useDb(), { exportsDir: f.exports, companyDir: f.company, actor: admin })
  if (!r.ok) throw createError({ statusCode: 500, statusMessage: `Import failed: ${r.error}` })
  return { ok: true, runId: r.runId, reproducesSap: r.recostOk, issues: r.issues.length }
})
