import { AppError } from '@easybook/contracts'

/** A calendar date in India, written `YYYY-MM-DD`. */
export type LocalDate = string

const DAY_MS = 24 * 60 * 60 * 1000
const INDIA_OFFSET_MS = 5.5 * 60 * 60 * 1000 // UTC+05:30 all year; India has no daylight saving

export const MAX_NIGHTS = 90
export const MAX_DAYS_AHEAD = 500

export function indiaToday(now: Date): LocalDate {
  return toLocalDate(now.getTime() + INDIA_OFFSET_MS)
}

/** The time in India, as `HH:MM`. */
export function indiaTime(now: Date): string {
  return new Date(now.getTime() + INDIA_OFFSET_MS).toISOString().slice(11, 16)
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return toLocalDate(parseLocalDate(date) + days * DAY_MS)
}

export function earlierDate(a: LocalDate, b: LocalDate): LocalDate {
  return a < b ? a : b
}

export function laterDate(a: LocalDate, b: LocalDate): LocalDate {
  return a < b ? b : a
}

/** Every night of a stay: check-in up to, but not including, check-out. */
export function stayNights(checkIn: LocalDate, checkOut: LocalDate): LocalDate[] {
  const start = parseLocalDate(checkIn)
  const end = parseLocalDate(checkOut)
  const nights: LocalDate[] = []
  for (let night = start; night < end; night += DAY_MS) nights.push(toLocalDate(night))
  return nights
}

export function assertBookableStay(
  checkIn: LocalDate,
  checkOut: LocalDate,
  today: LocalDate,
): void {
  const nights = daysBetween(checkIn, checkOut)
  const daysAhead = daysBetween(today, checkIn)
  if (daysAhead < 0) throw new AppError('INVALID_STAY', 'Check-in cannot be in the past')
  if (daysAhead > MAX_DAYS_AHEAD) {
    throw new AppError('INVALID_STAY', `Check-in can be at most ${MAX_DAYS_AHEAD} days ahead`)
  }
  if (nights < 1) throw new AppError('INVALID_STAY', 'Check-out must be after check-in')
  if (nights > MAX_NIGHTS) {
    throw new AppError('INVALID_STAY', `A stay can be at most ${MAX_NIGHTS} nights`)
  }
}

export function daysBetween(from: LocalDate, to: LocalDate): number {
  return (parseLocalDate(to) - parseLocalDate(from)) / DAY_MS
}

/** UTC midnight of the date, so date arithmetic never depends on the server's time zone. */
function parseLocalDate(date: LocalDate): number {
  const ms = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(`${date}T00:00:00Z`) : Number.NaN
  // Date.parse rolls 30 February over to March, so check that the date survives a round trip.
  if (Number.isNaN(ms) || toLocalDate(ms) !== date) {
    throw new AppError('INVALID_STAY', 'Dates must be real calendar dates written YYYY-MM-DD')
  }
  return ms
}

function toLocalDate(ms: number): LocalDate {
  return new Date(ms).toISOString().slice(0, 10)
}
