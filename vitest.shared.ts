import { defineConfig } from 'vitest/config'

// '@easybook/source' resolves workspace packages to their TypeScript source, so tests need no
// build. The other entries are Vite's defaults, which setting this option would otherwise drop.
export default defineConfig({
  ssr: {
    resolve: { conditions: ['@easybook/source', 'module', 'node', 'development|production'] },
  },
})
