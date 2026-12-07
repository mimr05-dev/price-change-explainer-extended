// Rate limiter kept in memory, counted per minute. Enough for one server process
const buckets = new Map<string, { count: number, reset: number }>()

export function hit(key: string, limit: number, windowMs = 60000): boolean {
  const now = Date.now()
  const b = buckets.get(key)
  if (!b || b.reset < now) {
    buckets.set(key, { count: 1, reset: now + windowMs })
    if (buckets.size > 10000) for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k)
    return true
  }
  b.count++
  return b.count <= limit
}

export function resetLimits() {
  buckets.clear()
}
