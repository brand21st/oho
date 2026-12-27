import { AppError } from '@easybook/contracts'
import { expect, test } from 'vitest'
import {
  addDays,
  assertBookableStay,
  earlierDate,
  indiaTime,
  indiaToday,
  laterDate,
  stayNights,
} from '../src/index.js'

test('uses the Indian date after midnight IST', () => {
  expect(indiaToday(new Date('2027-01-01T18:45:00Z'))).toBe('2027-01-02')
})

test('the Indian date changes exactly at 18:30 UTC', () => {
  expect(indiaToday(new Date('2027-01-01T18:29:59.999Z'))).toBe('2027-01-01')
  expect(indiaToday(new Date('2027-01-01T18:30:00Z'))).toBe('2027-01-02')
})

test('tells the time in India', () => {
  expect(indiaTime(new Date('2027-01-01T18:29:59Z'))).toBe('23:59')
  expect(indiaTime(new Date('2027-01-01T19:05:00Z'))).toBe('00:35')
})

test('adds and subtracts days across month, year and leap-day boundaries', () => {
  expect(addDays('2027-12-31', 1)).toBe('2028-01-01')
  expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
  expect(addDays('2027-03-01', -1)).toBe('2027-02-28')
})

test('check-out night is not included', () => {
  expect(stayNights('2027-02-27', '2027-03-01')).toEqual(['2027-02-27', '2027-02-28'])
})

test('stay limits', () => {
  const ok = (a: string, b: string) => () => assertBookableStay(a, b, '2027-01-02')
  expect(ok('2027-01-02', '2027-01-03')).not.toThrow()
  for (const [a, b] of [
    ['2027-01-01', '2027-01-03'], // past
    ['2027-01-05', '2027-01-05'], // no nights
    ['2027-01-05', addDays('2027-01-05', 91)],
    [addDays('2027-01-02', 501), addDays('2027-01-02', 502)],
    ['2027-02-30', '2027-03-02'], // not a real date
  ] as const)
    expect(ok(a, b)).toThrow(expect.objectContaining({ code: 'INVALID_STAY' }))
})

test('accepts the longest stay and the furthest check-in', () => {
  const today = '2027-01-02'
  expect(() => assertBookableStay(today, addDays(today, 90), today)).not.toThrow()
  const furthest = addDays(today, 500)
  expect(() => assertBookableStay(furthest, addDays(furthest, 90), today)).not.toThrow()
})

test.each(['', 'tomorrow', '2027-1-5', '2027-01-05T00:00:00Z', '2027-13-01', '2027-02-29'])(
  'rejects %j as a stay date',
  (date) => {
    expect(() => assertBookableStay('2027-01-02', date, '2027-01-02')).toThrow(AppError)
    expect(() => addDays(date, 1)).toThrow(AppError)
    expect(() => stayNights(date, '2027-03-02')).toThrow(AppError)
  },
)

test('rejects check-out before check-in', () => {
  expect(() => assertBookableStay('2027-01-05', '2027-01-04', '2027-01-02')).toThrow(AppError)
})

test('the earlier and the later of two dates', () => {
  expect(earlierDate('2027-01-09', '2027-01-10')).toBe('2027-01-09')
  expect(earlierDate('2027-02-01', '2027-01-10')).toBe('2027-01-10')
  expect(laterDate('2027-01-09', '2027-01-10')).toBe('2027-01-10')
  expect(laterDate('2027-02-01', '2027-01-10')).toBe('2027-02-01')
})
