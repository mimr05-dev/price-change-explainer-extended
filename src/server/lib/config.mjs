// The settings of the app. The environment variables win (developers and Docker),
// then settings.json in the user's data folder (installed Windows app, written by the first run pop-up)
// The names are the same as in .env.example
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const APP_NAME = 'PriceChangeExplainerExtended'

export const DEFAULTS = {
  NODE_ENV: 'production',
  HOST: '127.0.0.1',
  PORT: '3000',
  DATA_DIR: '', // database, backups and logs. Empty means the user's data folder
  DATABASE_FILE: '', // empty means DATA_DIR/app.sqlite
  EXPORTS_DIR: '',
  COMPANY_DIR: '',
  SAMPLE_MODE: '0', // 1 means sample data and demo supplier accounts, never in a real installation
  COOKIE_SECURE: '0', // 1 when served over HTTPS behind the reverse proxy
  SESSION_HOURS: '8',
  LOGIN_MAX_FAILURES: '5',
  LOGIN_LOCK_MINUTES: '15',
  LARGE_CHANGE_PCT: '30',
  API_RATE_PER_MIN: '300',
  LLM_PROVIDER: 'openai', // openai (any OpenAI compatible API) or stub (no AI)
  LLM_BASE_URL: 'https://api.openai.com/v1',
  LLM_API_KEY: '',
  LLM_MODEL: 'gpt-6-luna',
  LLM_TIMEOUT_MS: '25000',
  LLM_MAX_RETRIES: '1',
  LLM_PRICE_IN_PER_M: '0.10',
  LLM_PRICE_OUT_PER_M: '0.50',
  LLM_REASONING_EFFORT: 'low', // none, low, medium or high. Empty means it is not sent
  AI_USER_PER_MIN: '5',
  AI_DAILY_COST_CAP_USD: '2.00',
  PROMPT_VERSION: 'explain_v1',
  TZ_BUSINESS: 'Asia/Kuala_Lumpur',
  LOG_LEVEL: 'info',
}

export function osDataDir() {
  const base = process.platform === 'win32'
    ? (process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'))
    : (process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'))
  return path.join(base, APP_NAME)
}

export function settingsPath() {
  return path.join(process.env.SETTINGS_DIR || osDataDir(), 'settings.json')
}

let cached = null
export function loadConfig(fresh = false) {
  if (cached && !fresh) return cached
  const cfg = { ...DEFAULTS }
  try {
    const p = settingsPath()
    if (fs.existsSync(p)) {
      const saved = JSON.parse(fs.readFileSync(p, 'utf8'))
      for (const k of Object.keys(DEFAULTS)) if (saved[k] !== undefined) cfg[k] = String(saved[k])
    }
  } catch { /* the settings file cannot be read, keep the defaults */ }
  for (const k of Object.keys(DEFAULTS)) if (process.env[k] !== undefined && process.env[k] !== '') cfg[k] = process.env[k]
  if (!cfg.DATA_DIR) cfg.DATA_DIR = osDataDir()
  if (!cfg.DATABASE_FILE) cfg.DATABASE_FILE = path.join(cfg.DATA_DIR, 'app.sqlite')
  cached = cfg
  return cfg
}

export function saveSettings(values) {
  const p = settingsPath()
  fs.mkdirSync(path.dirname(p), { recursive: true })
  let current = {}
  try { current = JSON.parse(fs.readFileSync(p, 'utf8')) } catch { /* no file yet */ }
  for (const [k, v] of Object.entries(values)) if (k in DEFAULTS) current[k] = String(v)
  fs.writeFileSync(p, JSON.stringify(current, null, 2), { mode: 0o600 })
  cached = null
}

export function masked(v) {
  return v && v.length > 4 ? '********' + v.slice(-4) : (v ? 'set' : '')
}
