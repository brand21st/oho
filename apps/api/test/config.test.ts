import { expect, test } from 'vitest'
import { readConfig } from '../src/common/config.js'

test('an empty HOST keeps the API on this computer only', () => {
  expect(readConfig({ HOST: '' }).host).toBe('127.0.0.1')
  expect(readConfig({ HOST: '0.0.0.0' }).host).toBe('0.0.0.0')
})
