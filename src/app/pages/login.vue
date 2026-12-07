<script setup lang="ts">
const email = ref('')
const password = ref('')
const error = ref('')
const busy = ref(false)
const { data: setup } = await useFetch('/api/setup/status')
if (setup.value?.needed) await navigateTo('/setup')
async function submit() {
  error.value = ''
  if (!email.value || !password.value) {
    error.value = 'Enter your email and password.'
    return
  }
  busy.value = true
  try {
    await $fetch('/api/auth/login', { method: 'POST', body: { email: email.value, password: password.value } })
    const me = await loadMe()
    await navigateTo(me?.mustChangePassword ? '/account' : homeFor(me?.role))
  } catch (e) { error.value = errorText(e) } finally { busy.value = false }
}
</script>

<template>
  <div class="card" style="max-width:480px;margin:40px auto">
    <h1>Sign in</h1>
    <form novalidate @submit.prevent="submit">
      <label for="email">Email</label>
      <input id="email" v-model="email" type="email" autocomplete="username" required>
      <label for="pw">Password</label>
      <input id="pw" v-model="password" type="password" autocomplete="current-password" required>
      <p v-if="error" class="field-error" role="alert">{{ error }}</p>
      <p><button :disabled="busy">{{ busy ? 'Signing in…' : 'Sign in' }}</button></p>
    </form>
    <p class="hint">Privacy: we keep your email, name and company and a record of what you do here, only to manage supplier
      prices (PDPA 2010). Ask the administrator to see or correct your data.</p>
    <p class="hint">After 5 wrong passwords the account is locked for 15 minutes. Ask your administrator to unlock it sooner.</p>
  </div>
</template>
