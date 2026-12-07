<script setup lang="ts">
const { data, status } = await useFetch<Record<string, any>[]>('/api/procurement/products')
</script>
<template>
  <div>
    <h1>Products</h1>
    <p class="muted">Choose a product to see it re-costed with the submitted prices, compared with today's SAP cost and last year's BOM.</p>
    <p v-if="status === 'pending'"><span class="spin" aria-hidden="true" /> Loading…</p>
    <p v-else-if="!data?.length" class="card warn">No products yet: the SAP export files have not been imported.</p>
    <div v-else class="table-wrap"><table>
      <thead><tr><th>Product</th><th class="n">Last year (MYR)</th><th class="n">SAP today (MYR)</th><th class="n">Change</th></tr></thead>
      <tbody><tr v-for="p in data" :key="p.product">
        <td><NuxtLink :to="`/procurement/${p.product}`">{{ p.product }} {{ p.description }}</NuxtLink></td>
        <td class="n">{{ p.old_cost ?? 'n/a' }}</td><td class="n">{{ p.material_cost }}</td>
        <td class="n" :class="Number(p.material_cost) > Number(p.old_cost) ? 'up' : 'down'">{{ p.old_cost ? fmt(Number(p.material_cost) - Number(p.old_cost), true) : '' }}</td>
      </tr></tbody>
    </table></div>
  </div>
</template>
