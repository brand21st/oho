import type { Rates } from '@easybook/contracts/schemas'
import { parseRupees } from './money'
import { typed } from './values'

export const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]
const WEEKEND = [5, 6]
const list = new Intl.ListFormat('en-GB', { type: 'conjunction' })

/** "Friday and Saturday", for the nights that have the weekend price. */
export const weekendName = (days: readonly number[] = WEEKEND) =>
  list.format(days.map((day) => WEEKDAYS[day] ?? ''))

/** Reads the price fields. Their names start with `prefix`, so one form can hold several. */
export function readRates(values: FormData, prefix: string, saved?: Rates | null): Rates {
  const amount = (name: string) => parseRupees(typed(values, prefix + name))
  const includedAdults = Number(typed(values, `${prefix}includedAdults`))
  return {
    basePaise: amount('basePaise') ?? 0,
    weekendPaise: amount('weekendPaise'),
    weekendDays: saved?.weekendDays ?? WEEKEND,
    includedAdults,
    maxAdults: Number(typed(values, `${prefix}maxAdults`)) || includedAdults,
    maxChildren: Number(typed(values, `${prefix}maxChildren`)),
    extraAdultPaise: amount('extraAdultPaise') ?? 0,
    extraChildPaise: amount('extraChildPaise') ?? 0,
    minNights: Number(typed(values, `${prefix}minNights`)),
  }
}
