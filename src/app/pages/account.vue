<script setup lang="ts">
const me = useMe()
const current = ref('')
const next = ref('')
const msg = ref('')
const error = ref('')
async function change() {
  error.value = ''; msg.value = ''
  try {
    await $fetch('/api/auth/password', { method: 'POST', body: { current: current.value, next: next.value } })
    msg.value = 'Password changed.'
    current.value = ''; next.value = ''
    const u = await loadMe()
    await navigateTo(homeFor(u?.role))
  } catch (e) { error.value = errorText(e) }
}
</script>
<template>
  <div>
    <h1>My account</h1>
    <div v-if="me?.mustChangePassword" class="card warn" role="status">Please choose your own password before you continue.</div>
    <form class="card" novalidate @submit.prevent="change">
      <label for="cur">Current password</label><input id="cur" v-model="current" type="password" autocomplete="current-password">
      <label for="new">New password (at least 12 characters, with a number)</label><input id="new" v-model="next" type="password" autocomplete="new-password">
      <p v-if="error" class="field-error" role="alert">{{ error }}</p><p v-if="msg" role="status">{{ msg }}</p>
      <p><button>Change password</button></p>
    </form>
  </div>
</template>
