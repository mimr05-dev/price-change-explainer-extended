// Windows launcher of the installed app: pick a free port on 127.0.0.1, open the browser, run the production server
// Closing the console window stops the app
import net from 'node:net'
import { exec } from 'node:child_process'
import { loadConfig, osDataDir } from '../server/lib/config.mjs'
import { migrate, openDb } from '../server/lib/db.mjs'

const free = port => new Promise(res => {
  const s = net.createServer().once('error', () => res(false)).once('listening', () => s.close(() => res(true)))
  s.listen(port, '127.0.0.1')
})
process.env.DATA_DIR ||= osDataDir()
process.env.HOST = '127.0.0.1'
let port = Number(process.env.PORT || 3000)
while (!(await free(port))) port++
process.env.PORT = String(port)
const cfg = loadConfig(true)
const db = openDb(cfg.DATABASE_FILE)
migrate(db)
const firstRun = db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0
db.close()
const url = `http://127.0.0.1:${port}/${firstRun ? 'setup' : ''}`
console.log(`Supplier price system is running at ${url}\nClose this window to stop it.`)
setTimeout(() => exec(process.platform === 'win32' ? `start "" "${url}"` : `xdg-open "${url}"`), 1500)
await import('./start.mjs')
