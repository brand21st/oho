import { expect, test } from 'vitest'
import { readConfig } from '../src/common/config.js'

const production = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgres://x',
  REDIS_URL: 'redis://x',
  SUPABASE_JWKS_URL: 'https://x/jwks',
  SUPABASE_ISSUER: 'https://x',
  BOOKING_TOKEN_SECRET: 'a-long-random-value-made-for-this-test',
}

test('an empty HOST keeps the API on this computer only', () => {
  expect(readConfig({ HOST: '' }).host).toBe('127.0.0.1')
  expect(readConfig({ HOST: '0.0.0.0' }).host).toBe('0.0.0.0')
})

test.each(Object.keys(production).filter((name) => name !== 'NODE_ENV'))(
  'production does not start without %s, and says so',
  (name) => {
    expect(() => readConfig(production)).not.toThrow()
    expect(() => readConfig({ ...production, [name]: '' })).toThrow(name)
  },
)

test('production refuses a short booking secret', () => {
  expect(() => readConfig({ ...production, BOOKING_TOKEN_SECRET: 'short' })).toThrow(
    'BOOKING_TOKEN_SECRET',
  )
})
