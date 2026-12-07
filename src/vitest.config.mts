import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 20000,
    hookTimeout: 300000,
    fileParallelism: false,
    env: { LLM_PROVIDER: 'stub', LOG_LEVEL: 'error' },
  },
})
