import type { Rates } from '@easybook/contracts/schemas'
import { addDays, type LocalDate } from '@easybook/domain'

export interface DatePrice {
  night: LocalDate
  amountPaise: number
}
export const weekdayOf = (night: LocalDate) => new Date(`${night}T00:00:00Z`).getUTCDay()

/** The price of one night for the included guests. Keep in step with `quoteStay`. */
export function nightlyPaise(rates: Rates, special: DatePrice[], night: LocalDate): number {
  const chosen = special.find((price) => price.night === night)?.amountPaise
  const isWeekend = rates.weekendDays.includes(weekdayOf(night))
  return chosen ?? (isWeekend ? rates.weekendPaise : null) ?? rates.basePaise
}

/** Every night from the first to the last that is on one of these weekdays. */
export function nightsOn(from: LocalDate, to: LocalDate, weekdays: number[]): LocalDate[] {
  const nights: LocalDate[] = []
  for (let night = from; night <= to; night = addDays(night, 1)) {
    if (weekdays.includes(weekdayOf(night))) nights.push(night)
  }
  return nights
}

/** `month` is like 2027-01. */
export function moveMonth(month: string, by: number): string {
  const [year = 0, number = 1] = month.split('-').map(Number)
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7)
}
export const monthNights = (month: string) =>
  nightsOn(`${month}-01`, addDays(`${moveMonth(month, 1)}-01`, -1), [0, 1, 2, 3, 4, 5, 6])
