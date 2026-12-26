import { join } from 'node:path'
import { mergeConfig } from 'vitest/config'
import shared from '../../vitest.shared.ts'

export default mergeConfig(shared, {
  resolve: { alias: { '@': join(import.meta.dirname, '.') } },
  test: { include: ['test/**/*.test.ts'] },
})
