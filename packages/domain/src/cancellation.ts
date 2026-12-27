import { addDays, type LocalDate } from './dates.js'

export type CancellationPolicy = 'free_1_day' | 'free_7_days' | 'non_refundable'

const FREE_UNTIL_DAYS_BEFORE = { free_1_day: 1, free_7_days: 7 } as const

/** What goes back to the guest. The last free day counts until midnight in India. */
export function refundDue(input: {
  policy: CancellationPolicy
  by: 'guest' | 'owner'
  today: LocalDate
  checkIn: LocalDate
  paidPaise: number
  firstNightWithTaxPaise: number
}): number {
  const { policy, by, today, checkIn, paidPaise, firstNightWithTaxPaise } = input
  if (by === 'owner') return paidPaise
  if (policy === 'non_refundable') return 0
  const lastFreeDay = addDays(checkIn, -FREE_UNTIL_DAYS_BEFORE[policy])
  return today <= lastFreeDay ? paidPaise : Math.max(0, paidPaise - firstNightWithTaxPaise)
}
