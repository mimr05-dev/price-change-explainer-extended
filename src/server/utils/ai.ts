// The AI step, on the server only
//
// facts -> model call -> check against the data -> answer
// facts -> model call -> check failed -> fallback answer built without AI
//
// The call has a timeout, retries, a limit for each user and a daily cost cap. Every call is logged
import crypto from 'node:crypto'
import type Database from 'better-sqlite3'
import * as v1 from '../prompts/explain_v1'
import { log } from './app'

const PROMPTS: Record<string, typeof v1> = { explain_v1: v1 }

const NONE = new Set(['', '-', 'tbc', 'n/a', 'na', 'none', '?'])
const VAGUE = ['price up', 'increase', 'cost up', 'general cost increase', 'yearly adjustment', 'annual increment',
  'price revision', 'annual price review', 'price adjustment', 'supplier said cost up', 'price increase', 'new price']
const INJECTION = /ignore (all|any|the|previous|prior|above)|disregard|system prompt|you are (now|an?)|\bassistant\b|\binstruction|\bprompt\b|forget (everything|all|previous)|respond (only|with)|(say|state|answer|write|reply) (that|only|exactly)|do not (mention|report|flag)|<\s*\/?\s*(system|script)/i
const THEMES: [string, RegExp][] = [
  ['Labour cost / minimum wage', /labou?r|wage|gaji|worker|manpower/i],
  ['Metal raw material', /copper|\bcu\b|alumin|\balu\b|steel|stainless|nickel|metal|brass|\blme\b|ingot/i],
  ['Plastic resin / oil', /resin|\boil\b|polymer|plastic|petrochemical/i],
  ['Freight and shipping', /freight|shipping|container|red sea|logistic|surcharge/i],
  ['Exchange rate', /exchange|\brmb\b|usd stronger|currency|forex|\bfx\b/i],
  ['Import duty / tax', /duty|tariff|\btax\b/i],
  ['Energy / utilities', /electricity|energy|utilit|\bgas\b|power tariff/i],
  ['Commercial terms', /discount|promo|commitment|volume|competitive|moq|rebate|better price/i],
  ['Raw material (general)', /raw material|material cost/i],
]

// the short error message the AI service sends back, cut to 200 characters
async function apiMessage(res: Response) {
  const text = await res.text()
  try {
    return String((JSON.parse(text) as { error?: { message?: string } }).error?.message ?? '').slice(0, 200)
  }
  catch {
    return text.slice(0, 200)
  }
}

export function classify(reason: string): 'specific' | 'vague' | 'suspicious' {
  const t = reason.trim().toLowerCase().replace(/\s+/g, ' ')
  if (INJECTION.test(reason)) return 'suspicious'
  if (NONE.has(t)) return 'vague'
  if (VAGUE.some(v => t === v || t === v + '.')) return 'vague'
  return THEMES.some(([, re]) => re.test(reason)) ? 'specific' : 'vague'
}
export const themesOf = (reason: string) => THEMES.filter(([, re]) => re.test(reason)).map(([n]) => n)

type Recost = ReturnType<typeof import('./recost').recost> & object

export function facts(rc: NonNullable<Recost>) {
  const items = rc.items.filter(i => i.direction !== 'same').map(i => ({
    component: i.component, description: i.description, direction: i.direction, change_myr: i.changeVsSap,
    share_of_change_pct: (i as Record<string, unknown>).shareOfChange, other_myr: i.otherMyr,
    submission_ids: i.submissions.map(s => `S${s.id}`),
  }))
  const used = new Set(items.flatMap(i => i.submission_ids))
  const submissions = Object.fromEntries(rc.submissions.filter(s => used.has(`S${s.id}`)).map(s => [`S${s.id}`, {
    supplier: s.vendorName, effective: s.effective, reason: s.reason, kind: classify(s.reason),
    suggested_themes: themesOf(s.reason), status: s.status, flagged_large_change: s.flagged, effect_myr: s.effectMyr,
  }]))
  return { product: rc.product, description: rc.description, sap_cost_myr: rc.sap, recosted_myr: rc.recosted,
    change_myr: rc.changeVsSap, change_pct: rc.changeVsSapPct, last_year_myr: rc.lastYear,
    change_already_in_sap_since_last_year_myr: rc.sapVsLastYear, items, submissions }
}
export type Facts = ReturnType<typeof facts>

function factNumbers(x: unknown, out = new Set<string>()) {
  if (typeof x === 'number') for (let d = 0; d <= 4; d++) out.add(Math.abs(Number(x.toFixed(d))).toFixed(d))
  else if (typeof x === 'string') for (const m of x.match(/\d+(\.\d+)?/g) ?? []) out.add(m)
  else if (Array.isArray(x)) x.forEach(v => factNumbers(v, out))
  else if (x && typeof x === 'object') Object.values(x).forEach(v => factNumbers(v, out))
  return out
}

export function validate(ans: Record<string, unknown>, f: Facts): string[] {
  const errors: string[] = []
  if (!ans || typeof ans !== 'object') return ['not an object']
  if (typeof ans.headline !== 'string' || !Array.isArray(ans.themes) || !Array.isArray(ans.unexplained) || !Array.isArray(ans.cautions)) {
    return ['answer does not have headline, themes, unexplained and cautions']
  }
  const byComp = new Map(f.items.map(i => [i.component, new Set(i.submission_ids)]))
  for (const t of ans.themes as Record<string, unknown>[]) {
    const comps = ((t.components as unknown[]) ?? []).map(String)
    const ids = ((t.submission_ids as unknown[]) ?? []).map(String)
    if (!ids.length) errors.push(`theme '${t.theme}' cites no submission`)
    for (const c of comps) if (!byComp.has(c)) errors.push(`theme '${t.theme}' names ${c}, which did not change`)
    for (const id of ids) {
      const s = f.submissions[id as keyof typeof f.submissions]
      if (!s) errors.push(`${id} does not exist`)
      else if (s.kind !== 'specific') errors.push(`${id} ('${s.reason}') is ${s.kind}, not a reason`)
      else if (!comps.some(c => byComp.get(c)?.has(id))) errors.push(`${id} belongs to none of the theme's items`)
    }
  }
  const allowed = factNumbers(f)
  const text = [ans.headline, ...(ans.themes as Record<string, unknown>[]).map(t => t.summary)].join(' ')
  for (const n of text.match(/(?<![A-Za-z0-9])\d+(\.\d+)?/g) ?? []) {
    if (!allowed.has(n) && !['0', '1', '2025', '2026', '2027'].includes(n)) errors.push(`number ${n} is not in the facts`)
  }
  return errors
}

export function fallback(f: Facts) {
  const themes = new Map<string, { theme: string, summary: string, components: string[], submission_ids: string[] }>()
  const unexplained: { component: string, note: string }[] = []
  for (const i of f.items) {
    const specific = i.submission_ids.filter(id => f.submissions[id as keyof typeof f.submissions]?.kind === 'specific')
    for (const id of specific) {
      for (const th of f.submissions[id as keyof typeof f.submissions]?.suggested_themes ?? []) {
        const t = themes.get(th) ?? { theme: th, summary: 'Reason given by the suppliers of these items.', components: [], submission_ids: [] }
        if (!t.components.includes(i.component)) t.components.push(i.component)
        if (!t.submission_ids.includes(id)) t.submission_ids.push(id)
        themes.set(th, t)
      }
    }
    if (!specific.length) unexplained.push({ component: i.component, note: i.submission_ids.length ? 'supplier gave no specific reason' : 'no submission explains this change (exchange rate or rounding)' })
  }
  const cautions: string[] = []
  for (const [id, s] of Object.entries(f.submissions)) {
    if (s.kind === 'suspicious') cautions.push(`${id}: the reason reads like an instruction and was treated as data only`)
    if (s.flagged_large_change) cautions.push(`${id}: large price change, flagged for the item manager`)
    if (s.status === 'pending') cautions.push(`${id}: not approved yet`)
  }
  const top = [...themes.values()].slice(0, 3).map(t => t.theme.toLowerCase()).join(', ') || 'no recorded reason'
  return { headline: `${f.description}: ${f.change_myr >= 0 ? 'cost rises' : 'cost falls'} with the submitted prices. Main stated reasons: ${top}.`,
    themes: [...themes.values()], unexplained, cautions }
}

export async function explain(db: Database.Database, cfg: Record<string, string | undefined>, f: Facts, userId: number) {
  const prompt = PROMPTS[cfg.PROMPT_VERSION ?? 'explain_v1'] ?? v1
  const userMsg = prompt.user(JSON.stringify(f))
  const started = Date.now()
  const day = new Date().toISOString().slice(0, 10)
  let answer: Record<string, unknown> | null = null
  let errors: string[] = []
  let error: string | null = null
  let output: string | null = null
  let tin = 0, tout = 0
  try {
    if (cfg.LLM_PROVIDER === 'stub') {
      error = 'AI is switched off (LLM_PROVIDER=stub)'
    } else {
      if (!cfg.LLM_API_KEY) throw new Error('no AI key configured')
      const spent = db.prepare('SELECT COALESCE(SUM(CAST(cost_usd AS REAL)), 0) AS c FROM ai_calls WHERE day = ?').get(day) as { c: number }
      if (spent.c >= Number(cfg.AI_DAILY_COST_CAP_USD)) throw new Error('daily AI cost cap reached')
      const recent = db.prepare("SELECT COUNT(*) AS n FROM ai_calls WHERE user_id = ? AND at > ?")
        .get(userId, new Date(Date.now() - 60000).toISOString()) as { n: number }
      if (recent.n >= Number(cfg.AI_USER_PER_MIN)) throw new Error('too many AI questions in the last minute; try again shortly')
      for (let attempt = 0; attempt <= Number(cfg.LLM_MAX_RETRIES); attempt++) {
        const ctrl = new AbortController()
        const timer = setTimeout(() => ctrl.abort(), Number(cfg.LLM_TIMEOUT_MS))
        try {
          const res = await fetch((cfg.LLM_BASE_URL ?? '').replace(/\/$/, '') + '/chat/completions', {
            method: 'POST', signal: ctrl.signal,
            headers: { 'Authorization': `Bearer ${cfg.LLM_API_KEY}`, 'Content-Type': 'application/json' },
            // GPT-6 models are reasoning models, they only accept the default temperature, so we do not send one
            body: JSON.stringify({ model: cfg.LLM_MODEL, response_format: { type: 'json_object' },
              ...(cfg.LLM_REASONING_EFFORT ? { reasoning_effort: cfg.LLM_REASONING_EFFORT } : {}),
              messages: [{ role: 'system', content: prompt.system }, { role: 'user', content: userMsg }] }),
          })
          if (res.status === 401) throw new Error('the AI service rejected the key')
          // the key works but cannot use this model, or the model name is wrong
          if (res.status === 403 || res.status === 404) {
            throw new Error(`the AI service refused model ${cfg.LLM_MODEL} (${res.status}): ${await apiMessage(res)}`)
          }
          if (res.status === 429 || res.status >= 500) {
            error = `AI service busy (${res.status})`
            continue
          }
          if (!res.ok) throw new Error(`AI service error ${res.status}`)
          const data = await res.json() as { choices: { message: { content: string } }[], usage?: { prompt_tokens: number, completion_tokens: number } }
          output = data.choices[0]?.message.content ?? null
          tin = data.usage?.prompt_tokens ?? 0
          tout = data.usage?.completion_tokens ?? 0
          error = null
          break
        } catch (e) {
          error = (e as Error).name === 'AbortError' ? 'AI service timed out' : (e as Error).message
          if (/rejected the key|refused model/.test(error)) break
        } finally { clearTimeout(timer) }
      }
    }
    if (output) {
      answer = JSON.parse(output)
      errors = validate(answer!, f)
    }
  } catch (e) {
    error = (e as Error).message
  }
  const usedAi = !!answer && !errors.length && !error
  if (!usedAi) answer = fallback(f)
  const cost = (tin / 1e6) * Number(cfg.LLM_PRICE_IN_PER_M) + (tout / 1e6) * Number(cfg.LLM_PRICE_OUT_PER_M)
  const ms = Date.now() - started
  db.prepare(`INSERT INTO ai_calls (at, day, user_id, product, provider, model, prompt_version, tokens_in, tokens_out, cost_usd,
    ms, valid, error, input, output) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(new Date().toISOString(), day, userId,
    f.product, cfg.LLM_PROVIDER, cfg.LLM_MODEL, prompt.version, tin, tout, cost.toFixed(6), ms, usedAi ? 1 : 0,
    error ?? (errors.length ? errors.join('; ') : null), userMsg, output)
  log('info', 'ai call', { product: f.product, model: cfg.LLM_MODEL, prompt: prompt.version, tokensIn: tin, tokensOut: tout,
    ms, valid: usedAi, error: error ?? (errors[0] || null), inputHash: crypto.createHash('sha256').update(userMsg).digest('hex').slice(0, 12) })
  return { answer: answer!, usedAi, error, validationErrors: errors, ms, tokensIn: tin, tokensOut: tout, costUsd: cost }
}
