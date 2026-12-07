// Nuxt 4 settings. For production: npm run build, then npm start
export default defineNuxtConfig({
  compatibilityDate: '2026-11-01',
  devtools: { enabled: false },
  modules: ['@nuxt/eslint'],
  css: ['~/assets/main.css'],
  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      title: 'Supplier price submissions',
      meta: [{ name: 'viewport', content: 'width=device-width, initial-scale=1' }],
    },
  },
  nitro: {
    // better-sqlite3 is a native module, so it stays outside the bundle and its binary is copied into .output
    externals: { external: ['better-sqlite3'] },
  },
  typescript: { strict: true },
  eslint: { config: { stylistic: false } },
})
