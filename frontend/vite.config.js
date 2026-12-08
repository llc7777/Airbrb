import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { configDefaults } from 'vitest/config'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/setup.js',
    globalSetup: './scripts/vitest-backend.js',
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
  server: {
    port: 3000,
  },
})
