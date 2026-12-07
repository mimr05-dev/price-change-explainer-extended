<script setup lang="ts">
const tab = ref<'pending' | 'approved' | 'rejected'>('pending')
const { data: rows, refresh, status } = await useFetch<Record<string, any>[]>('/api/manager/queue', { query: { status: tab } })
const { data: overview, refresh: refreshOverview } = await useFetch<Record<string, any>>('/api/admin/overview', { query: { limit: 10 } })
const notes = reactive<Record<number, string>>({})
const msg = ref('')
const error = ref('')
const busy = ref<number | null>(null)
async function act(id: number, approve: boolean) {
  error.value = ''; msg.value = ''
  if (!approve && (notes[id] || '').trim().length < 5) { error.value = `S${id}: write why you reject it (at least 5 characters).`; return }
  busy.value = id
  try {
    await $fetch(`/api/manager/submissions/${id}/${approve ? 'approve' : 'reject'}`, { method: 'POST', body: { note: notes[id] || '' } })
    msg.value = `S${id} ${approve ? 'approved' : 'rejected'}.`
    await refresh()
  } catch (e) { error.value = errorText(e) } finally { busy.value = null }
}
async function reimport() {
  msg.value = 'Importing…'
  try {
    const r = await $fetch<{ reproducesSap: boolean, issues: number }>('/api/admin/import', { method: 'POST' })
    msg.value = `Import done. Re-costing reproduces SAP: ${r.reproducesSap ? 'yes' : 'NO'}. Issues flagged: ${r.issues}.`
    await refreshOverview()
  } catch (e) { error.value = errorText(e) }
}
</script>

<template>
  <div>
    <h1>Price approvals</h1>
    <div class="row" role="tablist">
      <button v-for="t in ['pending', 'approved', 'rejected']" :key="t" role="tab" :aria-selected="tab === t" :class="{ secondary: tab !== t }" @click="tab = t as any">{{ t }}</button>
      <a class="btn secondary" href="/api/manager/export" download>Download new approved prices for SAP</a>
      <a class="btn secondary" href="/api/manager/export?all=1" download>All approved prices</a>
    </div>
    <p class="hint">Check each reason: is it specific and does it match the size of the change? Flagged rows change more than the limit or change currency.</p>
    <p v-if="msg" role="status">{{ msg }}</p><p v-if="error" class="field-error" role="alert">{{ error }}</p>
    <p v-if="status === 'pending'"><span class="spin" aria-hidden="true" /> Loading…</p>
    <p v-else-if="!rows?.length" class="muted">Nothing here.</p>
    <div v-else class="table-wrap"><table>
      <thead><tr><th>No.</th><th>Supplier</th><th>Item</th><th class="n">Latest</th><th class="n">New</th><th class="n">Change</th><th>Effective</th><th>Supplier's reason</th><th>{{ tab === 'pending' ? 'Decision' : 'Decided' }}</th></tr></thead>
      <tbody><tr v-for="s in rows" :key="s.id">
        <td>S{{ s.id }} <span v-if="s.flagged_large" class="pill flag" :title="s.flag_note">flagged</span></td>
        <td>{{ s.vendor_name || ('vendor ' + s.vendor + ' (not in SAP)') }}</td>
        <td>{{ s.material }} {{ s.description }}</td>
        <td class="n">{{ s.previous_price ? `${s.previous_currency} ${s.previous_price} / ${s.previous_per}` : 'none' }}</td>
        <td class="n">{{ s.currency }} {{ s.price }} / {{ s.per }}</td>
        <td class="n" :class="Number(s.change_pct) > 0 ? 'up' : 'down'">{{ s.change_pct ? s.change_pct + '%' : '' }}</td>
        <td>{{ s.effective_date }}</td>
        <td><blockquote style="margin:0">{{ s.reason }}</blockquote><div v-if="s.flag_note" class="hint">{{ s.flag_note }}</div></td>
        <td v-if="tab === 'pending'">
          <label :for="'note' + s.id" class="hint" style="margin:0">Note (needed to reject)</label>
          <input :id="'note' + s.id" v-model="notes[s.id]" style="min-width:160px">
          <div class="row" style="margin-top:6px">
            <button :disabled="busy === s.id" @click="act(s.id, true)">Approve</button>
            <button class="danger" :disabled="busy === s.id" @click="act(s.id, false)">Reject</button>
          </div>
        </td>
        <td v-else>{{ s.decided_at?.slice(0, 10) }} {{ s.decision_note }} <span v-if="s.exported_at" class="pill ok">exported</span>
          <span v-if="s.in_sap" class="pill ok">in SAP</span><span v-else-if="s.status === 'approved'" class="pill flag">not in SAP yet</span></td>
      </tr></tbody>
    </table></div>

    <h2>Link with SAP</h2>
    <div class="card">
      <p v-if="overview?.lastImport">Last import {{ overview.lastImport.finished_at?.slice(0, 16).replace('T', ' ') }} UTC, SAP costing date {{ overview.lastImport.costing_date }}.
        Re-costing reproduces SAP: <strong>{{ overview.lastImport.recost_ok ? 'yes' : 'NO' }}</strong>.</p>
      <button class="secondary" @click="reimport">Re-read the SAP export files</button>
      <details v-if="overview?.issues?.length"><summary>{{ overview.issues.length }} flagged items in the legacy files (unknown suppliers or items)</summary>
        <ul><li v-for="(i, k) in overview.issues" :key="k"><span class="pill flag">{{ i.kind.replace('_', ' ') }}</span> {{ i.detail }}</li></ul></details>
    </div>
  </div>
</template>
