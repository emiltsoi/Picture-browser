/// <reference types="vitest" />
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  test: {
    globals: true,
    environment: 'happy-dom',
    include: ['tests/**/*.{test,spec}.{ts,tsx}'],
    setupFiles: ['./tests/setup.ts'],
    coverage: {
      // Measurement, not enforcement: the value is seeing what the suite
      // actually exercises — gatekeeping thresholds come later or never.
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**', 'electron/**'],
      exclude: ['**/*.d.ts', 'electron/main.ts', 'electron/preload.cts'],
    },
  },
})
