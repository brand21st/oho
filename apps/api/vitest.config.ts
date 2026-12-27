import { mergeConfig } from 'vitest/config'
import shared from '../../vitest.shared.ts'

export default mergeConfig(shared, {
  // Some tests copy a whole database first, which takes a while when every file runs at once.
  test: {
    globalSetup: ['../../packages/db/src/testing/global-setup.ts'],
    hookTimeout: 60_000,
    testTimeout: 20_000,
  },
})
