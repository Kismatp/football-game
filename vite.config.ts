import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Relative asset paths, so the same build works from a web host or a packaged WebView.
  base: './',
  server: { port: 5173 },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
})
