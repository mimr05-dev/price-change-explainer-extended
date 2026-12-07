<script setup lang="ts">
// asked from the browser, because only a request from the browser on this computer counts as local
const st = ref<{ needed: boolean, local: boolean, key?: string, model?: string, exportsDir?: string, companyDir?: string } | null>(null)
const f = reactive({ name: '', email: '', password: '', LLM_API_KEY: '', LLM_MODEL: '', EXPORTS_DIR: '', COMPANY_DIR: '', useSample: false })
onMounted(async () => {
  const status = await $fetch<NonNullable<typeof st.value>>('/api/setup/status')
  st.value = status
  if (!status.needed) return navigateTo('/login')
  f.LLM_MODEL = status.model || ''
  f.EXPORTS_DIR = status.exportsDir || ''
  f.COMPANY_DIR = status.companyDir || ''
})
const keyMsg = ref('')
const keyOk = ref(false)
const error = ref('')
const busy = ref(false)
async function testKey() {
  keyMsg.value = 'Testing…'
  const r = await $fetch<{ ok: boolean, message: string }>('/api/setup/test-key', { method: 'POST', body: { key: f.LLM_API_KEY, model: f.LLM_MODEL } })
    .catch(e => ({ ok: false, message: errorText(e) }))
  keyMsg.value = r.message
  keyOk.value = r.ok
}
const ready = computed(() => keyOk.value && f.name && f.email && f.password.length >= 12 && (f.useSample || (f.EXPORTS_DIR && f.COMPANY_DIR)))
async function save() {
  error.value = ''
  busy.value = true
  try {
    await $fetch('/api/setup', { method: 'POST', body: f })
    await navigateTo('/login')
  } catch (e) { error.value = errorText(e) } finally { busy.value = false }
}
</script>

<template>
  <div>
    <h1>First-time setup</h1>
    <p v-if="!st" role="status">Loading…</p>
    <div v-else-if="!st.local" class="card err" role="alert">Setup can only be done on the server itself (http://127.0.0.1). For a server, use <code>npm run create-admin</code>.</div>
    <form v-else class="card" novalidate @submit.prevent="save">
      <h2>AI service key</h2>
      <label for="key">Your AI key (your AI account is charged)</label>
      <input id="key" v-model="f.LLM_API_KEY" type="password" autocomplete="off" aria-describedby="keyhint">
      <p id="keyhint" class="hint">Get one from your AI provider, for example <a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener">platform.openai.com/api-keys</a>. Saved only on this computer; never shown again in full.</p>
      <button type="button" class="secondary" @click="testKey">Test key</button> <span role="status">{{ keyMsg }}</span>
      <details><summary>Advanced</summary><label for="model">Model</label><input id="model" v-model="f.LLM_MODEL"></details>
      <h2>Legacy system files</h2>
      <label for="exp">Folder with the SAP export files</label>
      <input id="exp" v-model="f.EXPORTS_DIR" :disabled="f.useSample" placeholder="C:\legacy-sap\exports">
      <label for="comp">Folder with the company's Excel files</label>
      <input id="comp" v-model="f.COMPANY_DIR" :disabled="f.useSample" placeholder="C:\legacy-sap\company_files">
      <p><label style="display:inline;font-weight:400"><input v-model="f.useSample" type="checkbox" style="width:auto"> Use sample data (3 fictional products, with demo accounts whose password is <code>Demo-Password-2026</code>)</label></p>
      <h2>First administrator</h2>
      <label for="n">Name</label><input id="n" v-model="f.name" autocomplete="name">
      <label for="e">Email</label><input id="e" v-model="f.email" type="email" autocomplete="username">
      <label for="p">Password (at least 12 characters, with a number)</label><input id="p" v-model="f.password" type="password" autocomplete="new-password">
      <p v-if="error" class="field-error" role="alert">{{ error }}</p>
      <p><button :disabled="!ready || busy">{{ busy ? 'Saving and importing…' : 'Save and start' }}</button></p>
    </form>
  </div>
</template>
