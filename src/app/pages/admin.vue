<script setup lang="ts">
const { data, refresh } = await useFetch<Record<string, any>>('/api/admin/users')
const { data: ov, refresh: refreshOv } = await useFetch<Record<string, any>>('/api/admin/overview', { query: { limit: 50 } })
const f = reactive({ email: '', name: '', role: 'supplier', vendor: '', password: '' })
const msg = ref('')
const error = ref('')
async function create() {
  error.value = ''; msg.value = ''
  try {
    const r = await $fetch<{ id: number, warning: string | null }>('/api/admin/users', { method: 'POST',
      body: { ...f, vendor: f.role === 'supplier' ? f.vendor : null } })
    msg.value = `Account created. Give the person the initial password in person; they must change it at first sign-in.${r.warning ? ' ' + r.warning : ''}`
    Object.assign(f, { email: '', name: '', vendor: '', password: '' })
    await refresh()
    await refreshOv()
  } catch (e) { error.value = errorText(e) }
}
async function update(id: number, body: Record<string, boolean>) {
  error.value = ''
  try { await $fetch(`/api/admin/users/${id}`, { method: 'PATCH', body }); await refresh(); await refreshOv() } catch (e) { error.value = errorText(e) }
}
</script>

<template>
  <div>
    <h1>Administration</h1>
    <h2>Create an account</h2>
    <form class="card" novalidate @submit.prevent="create">
      <div class="grid2">
        <div><label for="ae">Email</label><input id="ae" v-model="f.email" type="email" autocomplete="off"></div>
        <div><label for="an">Name</label><input id="an" v-model="f.name"></div>
        <div><label for="ar">Role</label><select id="ar" v-model="f.role">
          <option value="supplier">Supplier</option><option value="item_manager">Item manager</option>
          <option value="procurement">Procurement</option><option value="admin">Administrator</option></select></div>
        <div v-if="f.role === 'supplier'"><label for="av">Supplier (SAP vendor)</label><select id="av" v-model="f.vendor">
          <option value="">Choose…</option><option v-for="v in data?.vendors" :key="v.vendor" :value="v.vendor">{{ v.vendor }} {{ v.name }}</option></select></div>
        <div><label for="ap">Initial password (12+ characters, with a number)</label><input id="ap" v-model="f.password" type="password" autocomplete="new-password"></div>
      </div>
      <p v-if="error" class="field-error" role="alert">{{ error }}</p><p v-if="msg" role="status">{{ msg }}</p>
      <p><button>Create account</button></p>
    </form>
    <h2>Accounts</h2>
    <div class="table-wrap"><table>
      <thead><tr><th>Email</th><th>Name</th><th>Role</th><th>Supplier</th><th>State</th><th>Actions</th></tr></thead>
      <tbody><tr v-for="u in data?.users" :key="u.id">
        <td>{{ u.email }}</td><td>{{ u.name }}</td><td>{{ u.role.replace('_', ' ') }}</td>
        <td>{{ u.vendor ? (u.vendor_name || u.vendor + ' (NOT IN SAP)') : '' }}</td>
        <td><span class="pill" :class="u.disabled ? 'bad' : 'ok'">{{ u.disabled ? 'disabled' : 'active' }}</span>
          <span v-if="u.locked_until && u.locked_until > new Date().toISOString()" class="pill flag">locked</span>
          <span v-if="u.must_change_password" class="pill">must change password</span></td>
        <td class="row">
          <button v-if="!u.disabled" class="danger" @click="update(u.id, { disabled: true })">Disable</button>
          <button v-else class="secondary" @click="update(u.id, { disabled: false })">Enable</button>
          <button class="secondary" @click="update(u.id, { unlock: true })">Unlock</button>
        </td>
      </tr></tbody>
    </table></div>
    <h2>AI use (cost cap per day)</h2>
    <div class="table-wrap"><table><thead><tr><th>Day</th><th class="n">Calls</th><th class="n">Answers passing checks</th><th class="n">Tokens in / out</th><th class="n">Cost USD</th></tr></thead>
      <tbody><tr v-for="d in ov?.ai" :key="d.day"><td>{{ d.day }}</td><td class="n">{{ d.calls }}</td><td class="n">{{ d.valid }}</td><td class="n">{{ d.tokens_in }} / {{ d.tokens_out }}</td><td class="n">{{ d.cost_usd }}</td></tr></tbody></table></div>
    <h2>Audit trail (latest 50; the application cannot change these records)</h2>
    <div class="table-wrap"><table><thead><tr><th>When (UTC)</th><th>Who</th><th>What</th><th>Record</th><th>Old</th><th>New</th><th>Reason</th></tr></thead>
      <tbody><tr v-for="a in ov?.audit" :key="a.id"><td>{{ a.at.slice(0, 19).replace('T', ' ') }}</td><td>{{ a.actor_email }}</td><td>{{ a.action }}</td>
        <td>{{ a.entity }} {{ a.entity_id }}</td><td class="hint">{{ a.old_value }}</td><td class="hint">{{ a.new_value }}</td><td>{{ a.reason }}</td></tr></tbody></table></div>
  </div>
</template>
