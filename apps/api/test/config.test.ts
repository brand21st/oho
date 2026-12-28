import { expect, test } from 'vitest'
import { readConfig } from '../src/common/config.js'

const production = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgres://x',
  REDIS_URL: 'redis://x',
  SUPABASE_JWKS_URL: 'https://x/jwks',
  SUPABASE_ISSUER: 'https://x',
  BOOKING_TOKEN_SECRET: 'a-long-random-value-made-for-this-test',
  SUPABASE_URL: 'https://x',
  SUPABASE_SERVICE_KEY: 'service-key',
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

test('photos stay on this computer only in development', () => {
  expect(readConfig({}).photoStore.kind).toBe('local')
  expect(readConfig(production).photoStore).toMatchObject({ kind: 'supabase', url: 'https://x' })
  expect(() => readConfig({ ...production, PHOTO_STORE: 'local' })).toThrow('PHOTO_STORE')
  expect(() => readConfig({ PHOTO_STORE: 'supabase' })).toThrow('SUPABASE_URL')
  expect(() => readConfig({ PHOTO_STORE: 'elsewhere' })).toThrow('PHOTO_STORE')
})

test('development sign-in never runs in production, or where others can reach it', () => {
  expect(readConfig({}).devSignIn).toBe(false)
  expect(readConfig({ DEV_SIGN_IN: '1' }).devSignIn).toBe(true)
  expect(() => readConfig({ ...production, DEV_SIGN_IN: '1' })).toThrow(
    'DEV_SIGN_IN is not allowed in production',
  )
  expect(() => readConfig({ DEV_SIGN_IN: '1', HOST: '0.0.0.0' })).toThrow('DEV_SIGN_IN')
})
