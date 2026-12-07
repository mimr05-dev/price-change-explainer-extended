// First run pop-up: only while no account exists, and only from this computer
import { defineEventHandler } from 'h3'
import { masked } from '../../lib/config.mjs'
import { userCount } from '../../lib/users.mjs'
import { useConfig, useDb } from '../../utils/app'
import { isLocal } from '../../utils/local'

export default defineEventHandler((event) => {
  const cfg = useConfig()
  const needed = userCount(useDb()) === 0
  const local = isLocal(event)
  if (!needed || !local) return { needed, local } // nothing more once it is set up, or from another computer
  return { needed, local, key: masked(cfg.LLM_API_KEY), model: cfg.LLM_MODEL, exportsDir: cfg.EXPORTS_DIR, companyDir: cfg.COMPANY_DIR }
})
