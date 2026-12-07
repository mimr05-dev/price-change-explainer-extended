<script setup lang="ts">
const route = useRoute()
const id = String(route.params.id)
const asOf = ref<string | undefined>(undefined)
const includePending = ref(false)
const q = computed(() => ({ ...(asOf.value ? { asOf: asOf.value } : {}), includePending: includePending.value ? '1' : '0' }))
const { data: rc, status, error } = await useFetch<Record<string, any>>(`/api/procurement/products/${id}`, { query: q })
watchEffect(() => { if (rc.value && !asOf.value) asOf.value = rc.value.asOf })

const ai = ref<Record<string, any> | null>(null)
const aiBusy = ref(false)
const aiError = ref('')
async function explain() {
  aiBusy.value = true
  aiError.value = ''
  ai.value = null
  try {
    ai.value = await $fetch(`/api/procurement/products/${id}/explain`, { method: 'POST', query: q.value })
  } catch (e) { aiError.value = errorText(e) } finally { aiBusy.value = false }
}
const subById = computed(() => Object.fromEntries((rc.value?.submissions ?? []).map((s: any) => [`S${s.id}`, s])))
const descOf = (c: string) => rc.value?.items.find((i: any) => i.component === c)?.description ?? c
</script>

<template>
  <div>
    <p><NuxtLink to="/procurement">&larr; All products</NuxtLink></p>
    <p v-if="status === 'pending'"><span class="spin" aria-hidden="true" /> Re-costing…</p>
    <div v-else-if="error" class="card err" role="alert">{{ errorText(error) }}</div>
    <template v-else-if="rc">
      <h1>{{ rc.description }} <span class="muted">({{ rc.product }})</span></h1>
      <form class="card row" @submit.prevent>
        <div><label for="asof">Prices effective on</label><input id="asof" v-model="asOf" type="date" style="width:auto"></div>
        <div><label style="font-weight:400"><input v-model="includePending" type="checkbox" style="width:auto"> Include submissions not approved yet</label></div>
      </form>
      <div class="grid2">
        <div class="card"><div class="muted">Last year ({{ rc.lastYearDate }})</div><div style="font-size:24px">{{ fmt(rc.lastYear) }} MYR</div>
          <div class="hint">{{ rc.lastYearFile }}</div></div>
        <div class="card"><div class="muted">SAP today ({{ rc.sapCostingDate }})</div><div style="font-size:24px">{{ fmt(rc.sap) }} MYR</div>
          <div class="hint">Re-costing reproduces SAP: <span class="pill" :class="rc.reproducesSap ? 'ok' : 'bad'">{{ rc.reproducesSap ? 'yes' : 'NO, check the import' }}</span></div></div>
        <div class="card"><div class="muted">Re-costed with submitted prices ({{ rc.asOf }})</div><div style="font-size:24px">{{ fmt(rc.recosted) }} MYR</div>
          <div :class="rc.changeVsSap > 0 ? 'up' : 'down'">{{ fmt(rc.changeVsSap, true) }} MYR vs SAP ({{ rc.changeVsSapPct.toFixed(2) }}%);
            {{ fmt(rc.changeVsLastYear, true) }} vs last year</div></div>
      </div>

      <h2>Why it changes</h2>
      <div class="card" aria-live="polite">
        <p v-if="!rc.submissions.length" class="muted">No submitted price affects this product on {{ rc.asOf }}. The change since last year
          ({{ fmt(rc.sapVsLastYear, true) }} MYR) happened before this system; its reasons are in the item managers' Excel price lists.</p>
        <button v-else :disabled="aiBusy" @click="explain">{{ aiBusy ? 'Writing the explanation…' : 'Explain the change' }}</button>
        <span v-if="aiBusy" class="spin" aria-hidden="true" /> <span v-if="aiBusy" class="hint">up to 30 seconds</span>
        <p v-if="aiError" class="field-error" role="alert">{{ aiError }} The comparison and the suppliers' reasons below are still correct.</p>
        <template v-if="ai">
          <p><span class="pill" :class="ai.usedAi ? 'ok' : 'flag'">{{ ai.usedAi ? 'AI answer, every reason checked against the submissions' : 'Answer built without AI' }}</span>
            <span v-if="!ai.usedAi && ai.error" class="hint"> AI not used: {{ ai.error }}</span>
            <span v-if="!ai.usedAi && ai.validationErrors?.length" class="hint"> The AI answer failed the checks, so it is not shown.</span></p>
          <p style="font-size:18px"><strong>{{ ai.answer.headline }}</strong></p>
          <div v-for="t in ai.answer.themes" :key="t.theme" class="card">
            <h3 style="margin:0">{{ t.theme }}</h3><p class="muted">{{ t.summary }}</p>
            <p>Items: <span v-for="c in t.components" :key="c" class="pill" style="margin-right:4px">{{ c }} {{ descOf(c) }}</span></p>
            <blockquote v-for="sid in t.submission_ids" :key="sid">&ldquo;{{ subById[sid]?.reason }}&rdquo;
              <span class="muted">&mdash; {{ subById[sid]?.vendorName }}, effective {{ subById[sid]?.effective }}, submission {{ sid }}
                ({{ subById[sid]?.status }}), {{ fmt(subById[sid]?.effectMyr, true) }} MYR</span></blockquote>
          </div>
          <div v-if="ai.answer.unexplained.length" class="card warn"><strong>Changes no submitted reason accounts for</strong>
            <ul><li v-for="u in ai.answer.unexplained" :key="u.component">{{ u.component }} {{ descOf(u.component) }}: {{ u.note }}</li></ul></div>
          <div v-if="ai.answer.cautions.length" class="card warn"><strong>Check before you rely on this</strong>
            <ul><li v-for="c in ai.answer.cautions" :key="c">{{ c }}</li></ul></div>
          <p class="hint">{{ (ai.ms / 1000).toFixed(1) }} s, {{ ai.tokensIn }} tokens in, {{ ai.tokensOut }} out, about USD {{ ai.costUsd.toFixed(5) }}</p>
        </template>
      </div>

      <h2>Item by item</h2>
      <p class="muted">{{ rc.itemsUp }} items up and {{ rc.itemsDown }} down against SAP today.</p>
      <div class="table-wrap"><table>
        <thead><tr><th>Item</th><th class="n">Last year</th><th class="n">SAP today</th><th class="n">Re-costed</th><th class="n">Change vs SAP</th><th class="n">Share</th><th>Submitted prices used</th></tr></thead>
        <tbody><tr v-for="i in rc.items" :key="i.component">
          <td>{{ i.itemNo }} {{ i.component }} {{ i.description }}</td>
          <td class="n">{{ fmt(i.lastYear) }}</td><td class="n">{{ fmt(i.sap) }}</td><td class="n">{{ fmt(i.recosted) }}</td>
          <td class="n" :class="i.changeVsSap > 0 ? 'up' : (i.changeVsSap < 0 ? 'down' : '')">{{ fmt(i.changeVsSap, true) }}</td>
          <td class="n">{{ i.shareOfChange !== null ? i.shareOfChange.toFixed(1) + '%' : '' }}</td>
          <td><div v-for="s in i.submissions" :key="s.id" class="hint">S{{ s.id }} {{ s.vendorName }}: {{ s.oldPrice }} &rarr; {{ s.newPrice }}
            from {{ s.effective }} ({{ s.status }}<span v-if="s.flagged">, flagged</span>): &ldquo;{{ s.reason }}&rdquo;</div>
            <div v-if="Math.abs(i.otherMyr) >= 0.0001" class="hint">Not from a submission (exchange rate or rounding): {{ fmt(i.otherMyr, true) }}</div></td>
        </tr></tbody>
      </table></div>
    </template>
  </div>
</template>
