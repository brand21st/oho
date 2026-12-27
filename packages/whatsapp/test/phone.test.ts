import { describe, expect, it } from 'vitest'
import { isE164, parsePhone } from '../src/index.js'

describe('parsePhone', () => {
  it.each([
    ['98470 12345', '+919847012345'],
    ['+91 98470-12345', '+919847012345'],
    ['098470 12345', '+919847012345'],
    ['91 98470 12345', '+919847012345'],
    ['0091 98470 12345', '+919847012345'],
    ['+91 (0) 98470 12345', '+919847012345'],
    ['+91 484 234 5678', '+914842345678'],
    ['\u202a+91 98470\u201112345\u202c', '+919847012345'],
    ['98470\u00a012345', '+919847012345'],
    ['+44 (0)7911 123456', '+447911123456'],
    ['00971 (0)50 123 4567', '+971501234567'],
    ['+1 (415) 555-1212', '+14155551212'],
    ['+971 50 123 4567', '+971501234567'],
  ])('reads %j as %s', (input, expected) => {
    expect(parsePhone(input)).toBe(expected)
  })

  it.each([
    '',
    '123',
    '4155551212', // a foreign number without its country code
    '12345 67890',
    '+91 98470 1234',
    '+91 98470 123456',
    '+0 98470 12345',
    '98470 12345 ext 2',
    '98470+12345',
    '++919847012345',
    '+1234567890123456',
    'hotel',
  ])('refuses %j', (input) => {
    expect(parsePhone(input)).toBeNull()
  })
})

describe('isE164', () => {
  it('needs the plus sign and 8 to 15 digits', () => {
    expect(isE164('+919847012345')).toBe(true)
    expect(isE164('919847012345')).toBe(false)
    expect(isE164('+0919847012345')).toBe(false)
    expect(isE164('+1234567')).toBe(false)
    expect(isE164('+919847012345\n')).toBe(false)
  })
})
