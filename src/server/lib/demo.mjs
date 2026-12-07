// Sample mode only (SAMPLE_MODE=1, or "Use sample data" in the first run pop-up):
// demo accounts with a demo password. A normal installation never has these
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createUser } from './users.mjs'

export const DEMO_PASSWORD = 'Demo-Password-2026'

// the folder of this file, or nothing when the server is bundled and the file has no real path (Windows build)
function hereFolder() {
  try {
    return path.dirname(fileURLToPath(import.meta.url))
  }
  catch {
    return null
  }
}

export function sampleFolders() {
  const here = hereFolder()
  const candidates = [
    process.env.SAMPLE_DATA_DIR,
    path.resolve(process.cwd(), 'sample_data'),
    path.resolve(process.cwd(), '..', 'sample_data'),
    here ? path.resolve(here, '..', '..', '..', 'sample_data') : null,
  ].filter(Boolean)
  const root = candidates.find(c => fs.existsSync(path.join(c, 'exports'))) || candidates[1]
  return { exports: path.join(root, 'exports'), company: path.join(root, 'company_files') }
}

export const DEMO_ACCOUNTS = [
  { email: 'harmoni@demo.example', name: 'Harmoni Industrial (demo)', role: 'supplier', vendor: '100006' },
  { email: 'hochiminh@demo.example', name: 'Ho Chi Minh Hardware (demo)', role: 'supplier', vendor: '100018' },
  { email: 'manager@demo.example', name: 'Item manager (demo)', role: 'item_manager' },
  { email: 'procurement@demo.example', name: 'Procurement (demo)', role: 'procurement' },
  { email: 'admin@demo.example', name: 'Administrator (demo)', role: 'admin' },
]

export function seedDemo(db) {
  const exists = db.prepare('SELECT 1 FROM users WHERE email = ?')
  for (const a of DEMO_ACCOUNTS) {
    if (!exists.get(a.email)) createUser(db, { ...a, password: DEMO_PASSWORD, mustChange: false })
  }
}
