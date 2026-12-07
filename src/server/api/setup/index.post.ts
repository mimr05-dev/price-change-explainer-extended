// First run: save the AI key and the data folders (settings.json in the user's data folder) and create the
// first administrator. Only accepted from 127.0.0.1 and only while there are no accounts
import fs from 'node:fs'
import path from 'node:path'
import { createError, defineEventHandler } from 'h3'
import { loadConfig, saveSettings } from '../../lib/config.mjs'
import { sampleFolders, seedDemo } from '../../lib/demo.mjs'
import { runImport } from '../../lib/importer.mjs'
import { createUser, passwordProblem, userCount } from '../../lib/users.mjs'
import { requestId, useDb } from '../../utils/app'
import { body } from '../../utils/http'
import { isLocal } from '../../utils/local'
import { setupSchema } from '../../utils/schemas'

export default defineEventHandler(async (event) => {
  if (!isLocal(event)) throw createError({ statusCode: 403, statusMessage: 'Setup is only possible on the server itself.' })
  const db = useDb()
  if (userCount(db) > 0) throw createError({ statusCode: 409, statusMessage: 'Setup is already complete.' })
  const b = await body(event, setupSchema)
  const problem = passwordProblem(b.password)
  if (problem) throw createError({ statusCode: 400, statusMessage: problem })
  let folders = { exports: b.EXPORTS_DIR, company: b.COMPANY_DIR }
  if (b.useSample) folders = sampleFolders()
  else if (!fs.existsSync(path.join(folders.exports, 'SAP_EXPORT_COSTED_BOM.csv')) || !fs.existsSync(path.join(folders.company, 'price_lists'))) {
    throw createError({ statusCode: 400, statusMessage: 'The folders do not hold the SAP export files and the company files.' })
  }
  const settings: Record<string, string> = { EXPORTS_DIR: folders.exports, COMPANY_DIR: folders.company, SAMPLE_MODE: b.useSample ? '1' : '0' }
  if (b.LLM_API_KEY) settings.LLM_API_KEY = b.LLM_API_KEY
  if (b.LLM_MODEL) settings.LLM_MODEL = b.LLM_MODEL
  saveSettings(settings)
  loadConfig(true)
  const imp = await runImport(db, { exportsDir: folders.exports, companyDir: folders.company })
  if (!imp.ok) throw createError({ statusCode: 400, statusMessage: `The files could not be imported: ${imp.error}` })
  createUser(db, { email: b.email, name: b.name, role: 'admin', password: b.password, mustChange: false }, null, requestId(event))
  if (b.useSample) seedDemo(db)
  return { ok: true, reproducesSap: imp.recostOk }
})
