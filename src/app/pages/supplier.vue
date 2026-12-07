<script setup lang="ts">
interface Item { material: string, description: string, uom: string, latest: { price: string, currency: string, per: number, effective: string, source: string } | null, today: string }
const { data: items, error: itemsErr } = await useFetch<Item[]>('/api/supplier/items')
const { data: history, refresh, status: hStatus } = await useFetch<Record<string, any>[]>('/api/supplier/submissions')
const today = computed(() => items.value?.[0]?.today ?? new Date().toISOString().slice(0, 10))
const f = reactive({ material: '', price: '', currency: 'MYR', per: 1, effectiveDate: '', reason: '' })
const errs = reactive<Record<string, string>>({ material: '', price: '', effectiveDate: '', reason: '' })
const result = ref<{ id: number, flagged: boolean, flagNote: string | null, changePct: string | null } | null>(null)
const error = ref('')
const busy = ref(false)
const chosen = computed(() => items.value?.find(i => i.material === f.material))
watch(chosen, (c) => {
  if (c?.latest) {
    f.currency = c.latest.currency
    f.per = c.latest.per
  }
})

function check() {
  Object.assign(errs, { material: '', price: '', effectiveDate: '', reason: '' })
  if (!f.material) errs.material = 'Choose an item.'
  if (!/^\d{1,9}(\.\d{1,4})?$/.test(f.price) || Number(f.price) <= 0) errs.price = 'Enter a price above zero, with up to 4 decimals (for example 12.3456).'
  if (!f.effectiveDate) errs.effectiveDate = 'Choose the date the price starts.'
  else if (f.effectiveDate < today.value) errs.effectiveDate = 'The date cannot be in the past.'
  if (f.reason.trim().length < 5) errs.reason = 'Please say why the price changes (at least 5 characters).'
  return !Object.values(errs).some(Boolean)
}
async function submit() {
  error.value = ''
  result.value = null
  if (!check() || busy.value) return
  busy.value = true
  try {
    result.value = await $fetch('/api/supplier/submissions', { method: 'POST', body: { ...f, per: Number(f.per) } })
    f.price = ''; f.reason = ''
    await refresh()
  } catch (e) { error.value = errorText(e) } finally { busy.value = false }
}
</script>

<template>
  <div>
    <h1>Submit a new price</h1>
    <p class="muted">You can only see and change prices for the items you supply. Every price needs a reason; the item manager checks it.</p>
    <div v-if="itemsErr" class="card err" role="alert">Your items could not be loaded. {{ errorText(itemsErr) }}</div>
    <form class="card" novalidate @submit.prevent="submit">
      <div class="grid2">
        <div>
          <label for="item">Item</label>
          <select id="item" v-model="f.material" :aria-invalid="!!errs.material" aria-describedby="item-err">
            <option value="">Choose an item…</option>
            <option v-for="i in items" :key="i.material" :value="i.material">{{ i.material }} {{ i.description }}</option>
          </select>
          <p v-if="errs.material" id="item-err" class="field-error">{{ errs.material }}</p>
          <p v-if="chosen?.latest" class="hint">Latest price: {{ chosen.latest.currency }} {{ chosen.latest.price }} per {{ chosen.latest.per }}, from {{ chosen.latest.effective }} ({{ chosen.latest.source === 'sap' ? 'SAP' : 'approved submission' }})</p>
          <p v-else-if="items && !items.length" class="hint">No items are linked to your company. Contact the item manager.</p>
        </div>
        <div>
          <label for="price">New price</label>
          <input id="price" v-model="f.price" inputmode="decimal" :aria-invalid="!!errs.price" aria-describedby="price-err" placeholder="12.3456">
          <p v-if="errs.price" id="price-err" class="field-error">{{ errs.price }}</p>
        </div>
        <div>
          <label for="cur">Currency</label>
          <select id="cur" v-model="f.currency"><option>MYR</option><option>USD</option><option>EUR</option><option>CNY</option></select>
        </div>
        <div>
          <label for="per">Price per</label>
          <select id="per" v-model.number="f.per"><option :value="1">1 unit</option><option :value="100">100 units</option><option :value="1000">1000 units</option></select>
        </div>
        <div>
          <label for="date">Effective date (Malaysia time)</label>
          <input id="date" v-model="f.effectiveDate" type="date" :min="today" :aria-invalid="!!errs.effectiveDate" aria-describedby="date-err">
          <p v-if="errs.effectiveDate" id="date-err" class="field-error">{{ errs.effectiveDate }}</p>
        </div>
      </div>
      <label for="reason">Reason for the price (required)</label>
      <textarea id="reason" v-model="f.reason" maxlength="500" :aria-invalid="!!errs.reason" aria-describedby="reason-hint reason-err" />
      <p id="reason-hint" class="hint">Be specific, for example "copper price up 8% since March (LME)". Vague reasons such as "price up" are sent back.</p>
      <p v-if="errs.reason" id="reason-err" class="field-error">{{ errs.reason }}</p>
      <p v-if="error" class="field-error" role="alert">{{ error }}</p>
      <p><button :disabled="busy">{{ busy ? 'Sending…' : 'Submit price' }}</button></p>
      <div v-if="result" class="status" :class="result.flagged ? 'warn' : 'card'" role="status">
        Submitted as S{{ result.id }}. It is now waiting for the item manager.
        <span v-if="result.changePct"> Change: {{ result.changePct }}%.</span>
        <span v-if="result.flagged"> Flagged for a closer look: {{ result.flagNote }}.</span>
      </div>
    </form>

    <h2>My submissions</h2>
    <p v-if="hStatus === 'pending'"><span class="spin" aria-hidden="true" /> Loading…</p>
    <p v-else-if="!history?.length" class="muted">You have not submitted any prices yet.</p>
    <div v-else class="table-wrap"><table>
      <caption class="muted" style="text-align:left">History is kept; nothing is overwritten.</caption>
      <thead><tr><th>No.</th><th>Item</th><th class="n">Price</th><th>Effective</th><th>Reason</th><th>Status</th><th>Submitted</th></tr></thead>
      <tbody><tr v-for="s in history" :key="s.id">
        <td>S{{ s.id }}</td><td>{{ s.material }} {{ s.description }}</td>
        <td class="n">{{ s.currency }} {{ s.price }} / {{ s.per }}</td><td>{{ s.effective_date }}</td>
        <td>{{ s.reason }}</td>
        <td><span class="pill" :class="{ ok: s.status === 'approved', bad: s.status === 'rejected' }">{{ s.state }}</span>
          <span v-if="s.flagged_large" class="pill flag">flagged</span>
          <div v-if="s.decision_note" class="hint">Note: {{ s.decision_note }}</div></td>
        <td>{{ s.submitted_at.slice(0, 16).replace('T', ' ') }} UTC</td>
      </tr></tbody>
    </table></div>
  </div>
</template>
