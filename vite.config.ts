import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// `base` is set for GitHub Pages (served from /<repo>/). Override with VITE_BASE for other hosts.
export default defineConfig({
  base: process.env.VITE_BASE ?? '/hyrox-performance-lab/',
  plugins: [react()],
  test: {
    include: ['src/**/*.test.ts'],
  },
})
