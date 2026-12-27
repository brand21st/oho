import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { tokensMatch, verifySignature } from '../src/index.js'

const SECRET = 'app-secret'
const BODY = JSON.stringify({ object: 'whatsapp_business_account', name: 'Zoë' })
const sign = (body: string, secret = SECRET) =>
  `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`

describe('verifySignature', () => {
  it('accepts a body signed with the app secret, as text or bytes', () => {
    expect(verifySignature(BODY, sign(BODY), SECRET)).toBe(true)
    expect(verifySignature(Buffer.from(BODY), sign(BODY), SECRET)).toBe(true)
  })

  it('ignores spaces and line breaks around the secret', () => {
    expect(verifySignature(BODY, sign(BODY), ` ${SECRET}\n`)).toBe(true)
  })

  it('rejects a change of one character in the body or the signature', () => {
    const header = sign(BODY)
    const altered = header.slice(0, -1) + (header.endsWith('0') ? '1' : '0')
    expect(verifySignature(BODY.replace('w', 'x'), header, SECRET)).toBe(false)
    expect(verifySignature(BODY, altered, SECRET)).toBe(false)
  })

  it('rejects a signature made with another secret', () => {
    expect(verifySignature(BODY, sign(BODY, 'other'), SECRET)).toBe(false)
  })

  it.each([
    null,
    '',
    'sha256=',
    'sha256=tooshort',
    sign(BODY).slice(7),
    `sha512=${sign(BODY).slice(7)}`,
  ])('rejects the header %j', (header) => {
    expect(verifySignature(BODY, header, SECRET)).toBe(false)
  })

  it.each(['', '  '])('throws when the secret is %j, even for a missing header', (secret) => {
    expect(() => verifySignature(BODY, sign(BODY, secret), secret)).toThrow(/secret/)
    expect(() => verifySignature(BODY, null, secret)).toThrow(/secret/)
  })
})

describe('tokensMatch', () => {
  it('accepts only the same token', () => {
    expect(tokensMatch('verify-me', 'verify-me')).toBe(true)
    expect(tokensMatch('verify-me', 'verify-mf')).toBe(false)
    expect(tokensMatch('verify-me', 'verify-me-2')).toBe(false)
    expect(tokensMatch('abc', 'abc\0')).toBe(false)
  })

  it('never matches when no token is configured', () => {
    expect(tokensMatch('', '')).toBe(false)
  })
})
