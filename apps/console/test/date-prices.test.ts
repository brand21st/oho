import type { Rates } from '@easybook/contracts/schemas'
import { addDays, quoteStay } from '@easybook/domain'
import { expect, test } from 'vitest'
import { monthNights, moveMonth, nightlyPaise, nightsOn } from '@/lib/date-prices'

const rates: Rates = {
  basePaise: 4000_00,
  weekendPaise: 5000_00,
  weekendDays: [5, 6],
  includedAdults: 2,
  maxAdults: 3,
  maxChildren: 1,
  extraAdultPaise: 800_00,
  extraChildPaise: 0,
  minNights: 1,
}
const FRIDAY = '2027-01-15'

test('a date price wins over the weekend price, which wins over the normal one', () => {
  expect(nightlyPaise(rates, [], '2027-01-14')).toBe(4000_00)
  expect(nightlyPaise(rates, [], FRIDAY)).toBe(5000_00)
  expect(nightlyPaise(rates, [{ night: FRIDAY, amountPaise: 9000_00 }], FRIDAY)).toBe(9000_00)
  expect(nightlyPaise({ ...rates, weekendPaise: null }, [], FRIDAY)).toBe(4000_00)
})

test('it is the price a guest is asked for', () => {
  const special = [{ night: '2027-01-17', amountPaise: 7000_00 }]
  const overrides = { '2027-01-17': 7000_00 }
  for (let i = 0; i < 7; i++) {
    const night = addDays('2027-01-12', i)
    const stay = {
      checkIn: night,
      checkOut: addDays(night, 1),
      quantity: 1,
      adults: 2,
      children: 0,
    }
    const quote = quoteStay({ ...rates, overrides }, stay, { registered: false, slabs: [] })
    expect(nightlyPaise(rates, special, night)).toBe(quote.totalPaise)
  }
})

test('nights are chosen by date and weekday', () => {
  expect(nightsOn('2027-01-10', '2027-01-24', [5])).toEqual([FRIDAY, '2027-01-22'])
  expect(nightsOn('2027-01-10', '2027-01-09', [0, 1, 2, 3, 4, 5, 6])).toEqual([])
  expect(monthNights('2027-02')).toHaveLength(28)
  expect(moveMonth('2027-12', 1)).toBe('2028-01')
  expect(moveMonth('2027-01', -1)).toBe('2026-12')
})
