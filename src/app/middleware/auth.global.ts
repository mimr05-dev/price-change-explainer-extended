// Page guard. The server checks again on every API call, this only stops empty pages from showing
export default defineNuxtRouteMiddleware(async (to) => {
  if (to.path === '/setup') return
  const me = useMe().value ?? await loadMe().catch(() => null)
  if (to.path === '/login') return
  if (!me) return navigateTo('/login')
  if (me.mustChangePassword && to.path !== '/account') return navigateTo('/account')
  const need: Record<string, string[]> = { '/supplier': ['supplier'], '/manager': ['item_manager', 'admin'],
    '/admin': ['admin'], '/procurement': ['procurement', 'item_manager', 'admin'] }
  const key = Object.keys(need).find(k => to.path.startsWith(k))
  if (key && !need[key]?.includes(me.role)) return navigateTo(homeFor(me.role))
})
