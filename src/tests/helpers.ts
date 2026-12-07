import path from 'node:path'
import { migrate, openDb } from '../server/lib/db.mjs'
import { runImport } from '../server/lib/importer.mjs'
import { createUser } from '../server/lib/users.mjs'
import type { SessionUser } from '../server/utils/app'

export const SAMPLE = path.resolve(__dirname, '..', '..', 'sample_data')

export async function freshDb() {
  const db = openDb(':memory:')
  migrate(db)
  const r = await runImport(db, { exportsDir: path.join(SAMPLE, 'exports'), companyDir: path.join(SAMPLE, 'company_files') })
  if (!r.ok) throw new Error(r.error)
  return db
}

export function user(db: ReturnType<typeof openDb>, role: SessionUser['role'], vendor: string | null = null, email?: string): SessionUser {
  const e = email ?? `${role}-${vendor ?? 'x'}-${Math.random().toString(36).slice(2)}@test.example`
  const id = createUser(db, { email: e, name: e, role, vendor, password: 'Test-password-123', mustChange: false })
  return { id, email: e, name: e, role, vendor, must_change_password: 0 }
}

// vendor with an item in product 200001
export const HARMONI = '100006'
// the only vendor of an item in product 200006
export const HOCHI = '100018'
