import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // Integration tests need the local Supabase stack; they run via `pnpm test:integration`.
    exclude: ['**/node_modules/**', '**/dist/**', 'src/__tests__/integration/**'],
  },
})
