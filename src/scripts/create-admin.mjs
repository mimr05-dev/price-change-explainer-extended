// Create an administrator from the command line (servers and Docker). The password is typed, never kept in a file
// To run: npm run create-admin -- --email EMAIL --name NAME
import './_env.mjs'
import readline from 'node:readline'
import { loadConfig } from '../server/lib/config.mjs'
import { migrate, openDb } from '../server/lib/db.mjs'
import { createUser, passwordProblem } from '../server/lib/users.mjs'

const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined }
const email = arg('--email'); const name = arg('--name') || 'Administrator'
if (!email) { console.error('usage: npm run create-admin -- --email you@company.my --name "Your Name"'); process.exit(2) }
let password = process.env.ADMIN_PASSWORD // used by the automated tests
if (!password) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  rl._writeToOutput = s => { if (!s.includes('\n')) rl.output.write('*') }
  password = await new Promise(res => rl.question('Password (12+ characters, with a number): ', a => { rl.close(); console.log(); res(a) }))
}
const problem = passwordProblem(password)
if (problem) { console.error(problem); process.exit(2) }
const db = openDb(loadConfig().DATABASE_FILE)
migrate(db)
const id = createUser(db, { email, name, role: 'admin', password, mustChange: false })
console.log(`administrator ${email} created (id ${id})`)
db.close()
