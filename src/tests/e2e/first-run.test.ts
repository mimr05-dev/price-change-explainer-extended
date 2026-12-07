// End to end test of the first run: a fresh installation with no accounts opens the setup page on this computer
//
// Opens the page itself, not only the API, because the page is first built on the server
import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const PORT = 3250 + Math.floor(Math.random() * 50)
const BASE = `http://127.0.0.1:${PORT}`
let server: ChildProcess

beforeAll(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pcx-first-'))
  server = spawn(process.execPath, ['scripts/start.mjs'], { env: { ...process.env, DATA_DIR: dir, SETTINGS_DIR: dir, SAMPLE_MODE: '0',
    LLM_PROVIDER: 'stub', PORT: String(PORT), HOST: '127.0.0.1', LOG_LEVEL: 'error' }, stdio: 'inherit' })
  // wait until the server answers
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(BASE + '/api/health')).ok) return
    }
    catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 500))
  }
  throw new Error('server did not start')
})
afterAll(() => { server?.kill('SIGTERM') })

describe('first run on this computer', () => {
  it('the setup page does not refuse a request from 127.0.0.1', async () => {
    const html = await (await fetch(BASE + '/setup')).text()
    expect(html).toContain('First-time setup')
    expect(html).not.toContain('server itself')
  })

  it('the setup status says setup is needed and the request is local', async () => {
    const st = await (await fetch(BASE + '/api/setup/status')).json()
    expect(st).toMatchObject({ needed: true, local: true })
  })

  it('a request passed on by a proxy is not local', async () => {
    const st = await (await fetch(BASE + '/api/setup/status', { headers: { 'x-forwarded-for': '10.0.0.5' } })).json()
    expect(st.local).toBe(false)
  })
})
