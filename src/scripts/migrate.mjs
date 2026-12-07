import './_env.mjs'
import { loadConfig } from '../server/lib/config.mjs'
import { migrate, openDb } from '../server/lib/db.mjs'

const db = openDb(loadConfig().DATABASE_FILE)
console.log('applied:', migrate(db))
db.close()
