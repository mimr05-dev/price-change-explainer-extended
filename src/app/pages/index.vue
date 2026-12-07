<script setup lang="ts">
const me = useMe()
await navigateTo(homeFor(me.value?.role), { replace: true })
</script>
<template><p>Loading…</p></template>
