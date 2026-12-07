// Helpers to call the server and read its error messages
export interface Me { id: number, email: string, name: string, role: 'supplier' | 'item_manager' | 'procurement' | 'admin', vendor: string | null, mustChangePassword: boolean }

export const useMe = () => useState<Me | null>('me', () => null)
export const useNotes = () => useState<{ id: number, at: string, message: string }[]>('notes', () => [])

export async function loadMe() {
  // read everything that needs the Nuxt context before the first await
  const me = useMe()
  const notes = useNotes()
  const fetcher = useRequestFetch() // sends the cookie along when the page is rendered on the server
  const r = await fetcher<{ user: Me | null, notifications?: { id: number, at: string, message: string }[] }>('/api/auth/me')
  me.value = r.user
  notes.value = r.notifications ?? []
  return r.user
}

export function errorText(e: unknown): string {
  const err = e as { data?: { statusMessage?: string, message?: string }, statusMessage?: string, message?: string }
  return err?.data?.statusMessage || err?.data?.message || err?.statusMessage || 'Something went wrong. Please try again.'
}

export const homeFor = (role?: string) => ({ supplier: '/supplier', item_manager: '/manager', procurement: '/procurement', admin: '/admin' } as Record<string, string>)[role || ''] || '/login'

export function fmt(n: number | null | undefined, sign = false) {
  if (n === null || n === undefined) return 'n/a'
  const s = n.toFixed(4)
  return sign && n > 0 ? '+' + s : s
}
