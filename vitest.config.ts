import { defineConfig } from 'vitest/config'

// Separate from vite.config.ts so the PWA plugin is not loaded for tests.
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // Dates and month boundaries are checked in Kyiv time, like on the phone.
    env: { TZ: 'Europe/Kyiv' },
    restoreMocks: true,
    unstubGlobals: true,
    unstubEnvs: true,
  },
})
