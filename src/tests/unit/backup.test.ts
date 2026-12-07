import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { migrate, openDb } from '../../server/lib/db.mjs'
import { createSubmission } from '../../server/utils/prices'
import { runImport } from '../../server/lib/importer.mjs'
import { HARMONI, SAMPLE, user } from '../helpers'

describe('backup and restore', () => {
  it('a submission made before the backup is back after the restore', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pcx-'))
    const env = { ...process.env, DATA_DIR: dir, SETTINGS_DIR: dir, DATABASE_FILE: path.join(dir, 'app.sqlite') }
    const db = openDb(env.DATABASE_FILE)
    migrate(db)
    await runImport(db, { exportsDir: path.join(SAMPLE, 'exports'), companyDir: path.join(SAMPLE, 'company_files') })
    const s = createSubmission(db, user(db, 'supplier', HARMONI), { material: '100009', price: '13.9500', currency: 'MYR', per: 1,
      effectiveDate: '2027-01-01', reason: 'Nickel surcharge up 9%' }, { largePct: 30, today: '2026-12-07' })
    db.close()
    const bk = path.join(dir, 'bk.sqlite')
    execFileSync(process.execPath, ['scripts/backup.mjs', '--out', bk], { env })
    // the database is lost
    for (const ext of ['', '-wal', '-shm']) fs.rmSync(env.DATABASE_FILE + ext, { force: true })
    execFileSync(process.execPath, ['scripts/restore.mjs', '--from', bk], { env })
    const back = openDb(env.DATABASE_FILE)
    expect(back.prepare('SELECT reason FROM submissions WHERE id = ?').get(s.id)).toEqual({ reason: 'Nickel surcharge up 9%' })
    back.close()
  })
})
