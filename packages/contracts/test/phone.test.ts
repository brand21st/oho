import { expect, test } from 'vitest'
import { createRoomsSchema } from '../src/console.js'
import { phoneSchema } from '../src/phone.js'

test('phone numbers are read as people type them', () => {
  expect(phoneSchema.parse('98765 43210')).toBe('+919876543210')
  expect(phoneSchema.parse('098765-43210')).toBe('+919876543210')
  expect(phoneSchema.parse('+44 20 7946 0958')).toBe('+442079460958')
  expect(phoneSchema.safeParse('12345').success).toBe(false)
})

test('a room name is used once, also across room types', () => {
  const rooms = (...names: string[][]) =>
    createRoomsSchema.safeParse({ roomTypes: names.map((roomNames) => ({ name: 'A', roomNames })) })
      .success
  expect(rooms(['101', '102'], ['201'])).toBe(true)
  expect(rooms(['101', ' 101 '])).toBe(false)
  expect(rooms(['101'], ['101'])).toBe(false)
  expect(rooms([])).toBe(false)
})
