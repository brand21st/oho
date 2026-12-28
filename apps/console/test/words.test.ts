import { expect, test } from 'vitest'
import { formatPaise, parseRupees, priceText } from '@/lib/money'
import { roomNames, splitNames } from '@/lib/room-names'

test('room names count on from the first one', () => {
  expect(roomNames('101', 3)).toEqual(['101', '102', '103'])
  expect(roomNames('A9', 2)).toEqual(['A9', 'A10'])
  expect(roomNames('007', 2)).toEqual(['007', '008'])
  expect(roomNames('Garden', 2)).toEqual(['Garden 1', 'Garden 2'])
  expect(roomNames('Garden', 1)).toEqual(['Garden'])
  expect(splitNames(' 101, 102,,\n103 ')).toEqual(['101', '102', '103'])
})

test('prices are read as people type them', () => {
  expect(parseRupees('₹4,100')).toBe(410000)
  expect(parseRupees('4100.50')).toBe(410050)
  for (const wrong of ['0', '-5', 'four', '', '1.234']) expect(parseRupees(wrong)).toBeNull()
  expect(formatPaise(410000)).toBe('₹4,100')
  expect(formatPaise(410050)).toBe('₹4,100.50')
  expect(priceText(410000)).toBe('4,100')
  expect(priceText(null)).toBe('')
})
