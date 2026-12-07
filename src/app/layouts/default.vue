<script setup lang="ts">
const me = useMe()
const notes = useNotes()
const route = useRoute()
async function signOut() {
  await $fetch('/api/auth/logout', { method: 'POST' })
  me.value = null
  await navigateTo('/login')
}
async function markRead() {
  await $fetch('/api/notifications/read', { method: 'POST' })
  notes.value = []
}
const links = computed(() => {
  const r = me.value?.role
  const l: { to: string, label: string }[] = []
  if (r === 'supplier') l.push({ to: '/supplier', label: 'My prices' })
  if (r === 'item_manager' || r === 'admin') l.push({ to: '/manager', label: 'Approvals' })
  if (r && r !== 'supplier') l.push({ to: '/procurement', label: 'Procurement' })
  if (r === 'admin') l.push({ to: '/admin', label: 'Administration' })
  if (r) l.push({ to: '/account', label: 'My account' })
  return l
})
</script>

<template>
  <div>
    <a class="skip" href="#main">Skip to content</a>
    <header class="top">
      <span class="brand">Randicor Epic: supplier prices</span>
      <nav aria-label="Main">
        <NuxtLink v-for="l in links" :key="l.to" :to="l.to" :aria-current="route.path.startsWith(l.to) ? 'page' : undefined">{{ l.label }}</NuxtLink>
      </nav>
      <span v-if="me" class="who">{{ me.name }} ({{ me.role.replace('_', ' ') }})
        <button class="secondary" style="margin-left:8px" @click="signOut">Sign out</button></span>
    </header>
    <main id="main">
      <div v-if="notes.length" class="card warn" role="status">
        <strong>Messages</strong> <span class="muted">(e-mail is simulated: messages are shown here)</span>
        <ul><li v-for="n in notes" :key="n.id">{{ n.message }} <span class="muted">{{ n.at.slice(0, 16).replace('T', ' ') }}</span></li></ul>
        <button class="secondary" @click="markRead">Mark as read</button>
      </div>
      <slot />
    </main>
  </div>
</template>
