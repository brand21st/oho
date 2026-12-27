import { mergeConfig } from 'vitest/config'
import shared from '../../vitest.shared.ts'

export default mergeConfig(shared, {
  test: { globalSetup: ['../../packages/db/src/testing/global-setup.ts'], hookTimeout: 60_000 },
})
