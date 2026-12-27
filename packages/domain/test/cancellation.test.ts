import { expect, test } from 'vitest'
import { refundDue } from '../src/index.js'

const base = {
  by: 'guest',
  checkIn: '2027-02-10',
  paidPaise: 500000,
  firstNightWithTaxPaise: 280000,
} as const

test.each([
  ['free_1_day', '2027-02-09', 500000],
  ['free_1_day', '2027-02-10', 220000],
  ['free_7_days', '2027-02-03', 500000],
  ['free_7_days', '2027-02-04', 220000],
  ['non_refundable', '2027-01-01', 0],
] as const)('guest cancels a %s booking on %s', (policy, today, refund) => {
  expect(refundDue({ ...base, policy, today })).toBe(refund)
})

test('the owner keeps at most what was paid', () => {
  expect(refundDue({ ...base, policy: 'free_1_day', today: '2027-02-10', paidPaise: 100000 })).toBe(
    0,
  )
})

test('the owner cancelling always refunds everything', () => {
  for (const policy of ['free_1_day', 'free_7_days', 'non_refundable'] as const) {
    expect(refundDue({ ...base, policy, by: 'owner', today: '2027-02-10' })).toBe(500000)
  }
})
