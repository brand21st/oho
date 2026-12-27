import { describe, expect, it } from 'vitest'
import { decryptSecret, encryptSecret, type SecretKeys } from '../src/index.js'

const ONE = '11'.repeat(32)
const TWO = '22'.repeat(32)
const keys: SecretKeys = { current: 'k1', all: { k1: ONE } }

describe('encryptSecret and decryptSecret', () => {
  it.each(['EAAG-token', '', 'token-✓-🔐-മലയാളം'])('recovers %j', (text) => {
    expect(decryptSecret(encryptSecret(text, keys), keys)).toBe(text)
  })

  it('gives a different value each time', () => {
    expect(encryptSecret('same', keys)).not.toBe(encryptSecret('same', keys))
  })

  it('throws when any single character is changed', () => {
    const value = encryptSecret('secret', keys)
    for (let i = 0; i < value.length; i++) {
      for (const char of ['0', '1', 'A', ':']) {
        if (value[i] === char) continue
        const altered = value.slice(0, i) + char + value.slice(i + 1)
        expect(() => decryptSecret(altered, keys), altered).toThrow()
      }
    }
    expect(() => decryptSecret(value.toUpperCase(), keys)).toThrow()
  })

  it.each(['', 'plain', 'k1:aa:bb', 'k1:aa:bb:cc', 'k1:aa:bb:cc:dd'])('refuses %j', (value) => {
    expect(() => decryptSecret(value, keys)).toThrow()
  })

  it('refuses a shortened auth tag', () => {
    const value = encryptSecret('secret', keys)
    expect(() => decryptSecret(value.slice(0, -16), keys)).toThrow()
  })

  it('opens old values after a new key is added, and writes with the new key', () => {
    const old = encryptSecret('token', keys)
    const rotated: SecretKeys = { current: 'k2', all: { k1: ONE, k2: TWO } }
    expect(decryptSecret(old, rotated)).toBe('token')
    const fresh = encryptSecret('token', rotated)
    expect(fresh.startsWith('k2:')).toBe(true)
    expect(decryptSecret(fresh, rotated)).toBe('token')
    expect(() => decryptSecret(old, { current: 'k2', all: { k2: TWO } })).toThrow(/k1/)
  })

  it('refuses wrong keys without showing them', () => {
    const bad = `${'zz'.repeat(31)}aa`
    const cases: SecretKeys[] = [
      { current: 'k2', all: { k1: ONE } },
      { current: 'k1', all: { k1: bad } },
      { current: 'k1', all: { k1: '11' } },
      { current: 'a:b', all: { 'a:b': ONE } },
      { current: 'constructor', all: {} },
    ]
    for (const broken of cases) {
      let message = ''
      try {
        encryptSecret('token', broken)
      } catch (error) {
        message = String(error)
      }
      expect(message).not.toBe('')
      expect(message).not.toContain(bad)
      expect(message).not.toContain('token')
    }
  })
})
