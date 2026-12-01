import { defineConfig } from 'vitest/config'

// Pure unit files share nothing, so they run in parallel; integration and tool tests share the
// one disposable PostgreSQL database and the fixed test port, so they stay serial.
const shared = { testTimeout: 30_000, hookTimeout: 30_000 }
export default defineConfig({
  test: {
    projects: [
      { test: { ...shared, name: 'unit', include: ['tests/unit/**/*.test.ts'], fileParallelism: true } },
      { test: { ...shared, name: 'serial', include: ['tests/integration/**/*.test.ts', 'tests/tools/**/*.test.ts'], fileParallelism: false } },
    ],
  },
})
