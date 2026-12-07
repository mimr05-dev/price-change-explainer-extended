// End to end test: start the production build the same way an operator does, then go through the main journey over HTTP
//
// supplier submits -> other supplier cannot see it -> item manager approves -> procurement re-costs -> explanation -> SAP export file
//
// Also checks health, security headers and the login lock-out
import { execSync, spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

const PORT = 3190 + Math.floor(Math.random() * 50)
const BASE = `http://127.0.0.1:${PORT}`
let server: ChildProcess
const PW = 'Demo-Password-2026'

class Client {
  cookie = ''
  async req(method: string, url: string, body?: unknown) {
    const res = await fetch(BASE + url, { method, headers: { 'content-type': 'application/json', cookie: this.cookie }, body: body ? JSON.stringify(body) : undefined })
    const sc = res.headers.get('set-cookie')
    if (sc) this.cookie = sc.split(';')[0]
    const text = await res.text()
    let data: any = text
    try { data = JSON.parse(text) } catch { /* the answer is csv or html */ }
    return { status: res.status, data, headers: res.headers }
  }
  login(email: string, password = PW) { return this.req('POST', '/api/auth/login', { email, password }) }
}

beforeAll(async () => {
  if (!fs.existsSync('.output/server/index.mjs')) execSync('npx nuxt build', { stdio: 'inherit' })
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pcx-e2e-'))
  server = spawn(process.execPath, ['scripts/start.mjs'], { env: { ...process.env, DATA_DIR: dir, SETTINGS_DIR: dir, SAMPLE_MODE: '1',
    LLM_PROVIDER: 'stub', PORT: String(PORT), HOST: '127.0.0.1', LOG_LEVEL: 'error' }, stdio: 'inherit' })
  // wait until the server answers and the sample import has finished
  for (let i = 0; i < 120; i++) {
    try {
      const res = await fetch(BASE + '/api/health')
      if (res.ok && (await res.json()).legacyImport) return
    }
    catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 500))
  }
  throw new Error('server did not start')
})
afterAll(() => { server?.kill('SIGTERM') })

describe('main journey', () => {
  it('health reports app and database', async () => {
    const r = await new Client().req('GET', '/api/health')
    expect(r.data).toMatchObject({ status: 'ok', database: 'ok', legacyImport: { reproducesSap: true } })
  })

  it('every API route needs sign-in, and pages carry security headers', async () => {
    const c = new Client()
    for (const url of ['/api/supplier/items', '/api/manager/queue', '/api/admin/users', '/api/procurement/products']) {
      expect((await c.req('GET', url)).status).toBe(401)
    }
    const page = await c.req('GET', '/login')
    expect(page.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
    expect(page.headers.get('x-content-type-options')).toBe('nosniff')
  })

  it('supplier -> item manager -> procurement -> SAP export', async () => {
    const sup = new Client()
    const login = await sup.login('hochiminh@demo.example')
    expect(login.status).toBe(200)
    expect(sup.cookie).toMatch(/^pcx_session=/)
    const items = (await sup.req('GET', '/api/supplier/items')).data
    expect(items.map((i: any) => i.material)).toContain('100023')
    // validation on the server
    expect((await sup.req('POST', '/api/supplier/submissions', { material: '100023', price: '4.2', currency: 'USD', per: 1,
      effectiveDate: '2027-01-01', reason: '' })).status).toBe(400)
    const created = await sup.req('POST', '/api/supplier/submissions', { material: '100023', price: '4.2000', currency: 'USD', per: 1,
      effectiveDate: '2027-01-01', reason: 'Import duty on motors raised from January' })
    expect(created.status).toBe(201)
    const id = created.data.id
    // the same submission twice is refused
    expect((await sup.req('POST', '/api/supplier/submissions', { material: '100023', price: '4.2000', currency: 'USD', per: 1,
      effectiveDate: '2027-01-01', reason: 'Import duty on motors raised from January' })).status).toBe(409)

    // another supplier cannot see or use it, even when calling the API directly
    const other = new Client()
    await other.login('harmoni@demo.example')
    expect((await other.req('GET', '/api/supplier/submissions')).data).toEqual([])
    expect((await other.req('POST', '/api/supplier/submissions', { material: '100023', price: '1', currency: 'USD', per: 1,
      effectiveDate: '2027-01-01', reason: 'not my item at all' })).status).toBe(403)
    expect((await other.req('POST', `/api/manager/submissions/${id}/approve`, { note: '' })).status).toBe(403)

    const mgr = new Client()
    await mgr.login('manager@demo.example')
    const q = (await mgr.req('GET', '/api/manager/queue')).data
    expect(q.find((s: any) => s.id === id)).toBeTruthy()
    expect((await mgr.req('POST', `/api/manager/submissions/${id}/approve`, { note: 'Checked with customs notice' })).data.status).toBe('approved')
    expect((await sup.req('GET', '/api/auth/me')).data.notifications[0].message).toContain(`S${id} was approved`)

    const pro = new Client()
    await pro.login('procurement@demo.example')
    const rc = (await pro.req('GET', '/api/procurement/products/200006?asOf=2027-01-01')).data
    expect(rc.reproducesSap).toBe(true)
    expect(rc.items[0].component).toBe('100023')
    expect(rc.items[0].submissions[0]).toMatchObject({ id, reason: 'Import duty on motors raised from January' })
    const ex = (await pro.req('POST', '/api/procurement/products/200006/explain?asOf=2027-01-01')).data
    expect(ex.answer.themes[0].submission_ids).toContain(`S${id}`)

    const csv = (await mgr.req('GET', '/api/manager/export')).data as string
    expect(csv).toContain(`0000100018;HO CHI MINH HARDWARE JSC;000000000000100023;MOTOR 120W;4,2000;USD;1;01.01.2027`)

    const admin = new Client()
    await admin.login('admin@demo.example')
    const audit = (await admin.req('GET', '/api/admin/overview')).data.audit.map((a: any) => a.action)
    expect(audit).toEqual(expect.arrayContaining(['login', 'submission_created', 'submission_approved', 'price_changed', 'sap_export']))
  })

  it('locks an account after 5 wrong passwords', async () => {
    const c = new Client()
    for (let i = 0; i < 5; i++) expect((await c.login('procurement@demo.example', 'wrong-password-1')).status).toBe(401)
    expect((await c.login('procurement@demo.example')).status).toBe(401) // right password, but the account is locked
  })

  it('rate limits sign-in attempts from one address', async () => {
    const c = new Client()
    const codes = []
    for (let i = 0; i < 25; i++) codes.push((await c.login(`nobody${i}@demo.example`, 'wrong-password-1')).status)
    expect(codes).toContain(429)
  })
})
