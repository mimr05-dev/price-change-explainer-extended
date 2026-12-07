// On start: open the database and apply the migrations, import the legacy files when nothing was imported yet,
// set up the sample mode when asked, and close the database cleanly on stop
import { defineNitroPlugin } from 'nitropack/runtime'
import { closeDb } from '../lib/db.mjs'
import { latestImport, runImport } from '../lib/importer.mjs'
import { seedDemo, sampleFolders } from '../lib/demo.mjs'
import { log, useConfig, useDb } from '../utils/app'

export default defineNitroPlugin(async (nitro) => {
  const cfg = useConfig()
  const db = useDb()
  log('info', 'database ready', { file: cfg.DATABASE_FILE.replace(/.*[\\/]/, '') })
  if (cfg.SAMPLE_MODE === '1' && !latestImport(db)) {
    // the demo accounts first, so they can sign in while the sample files are still being imported
    seedDemo(db)
    const f = sampleFolders()
    const r = await runImport(db, { exportsDir: f.exports, companyDir: f.company })
    log(r.ok ? 'info' : 'error', 'sample data imported', { ok: r.ok, recostOk: r.recostOk, error: r.error, folder: f.exports })
  } else if (!latestImport(db) && cfg.EXPORTS_DIR && cfg.COMPANY_DIR) {
    const r = await runImport(db, { exportsDir: cfg.EXPORTS_DIR, companyDir: cfg.COMPANY_DIR })
    log(r.ok ? 'info' : 'error', 'legacy import on first start', { ok: r.ok, recostOk: r.recostOk, error: r.error })
  }
  nitro.hooks.hook('close', () => {
    closeDb()
    log('info', 'stopped cleanly')
  })
})
