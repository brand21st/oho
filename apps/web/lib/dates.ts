import { addDays, assertBookableStay, daysBetween } from '@easybook/domain'
import { fill, text } from './text'

/** A chosen stay. Dates are `YYYY-MM-DD` in India, so they sort and compare as text. */
export interface StayDates {
  checkIn: string
  checkOut: string
}

/** Null when the dates are missing, past or otherwise impossible to book. */
export function readStay(checkIn: string, checkOut: string, today: string): StayDates | null {
  try {
    assertBookableStay(checkIn, checkOut, today)
    return { checkIn, checkOut }
  } catch {
    return null
  }
}

export const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay()
export const monthStart = (date: string) => `${date.slice(0, 8)}01`

/** The same day in another month, or that month's last day when it is shorter. */
export function addMonths(date: string, months: number): string {
  const [year = 0, month = 0, day = 0] = date.split('-').map(Number)
  const start = new Date(Date.UTC(year, month - 1 + months, 1)).toISOString().slice(0, 10)
  return addDays(start, Math.min(day, daysInMonth(start)) - 1)
}

export function daysInMonth(start: string): number {
  const [year = 0, month = 0] = start.split('-').map(Number)
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/** Friday to Sunday: this week's while it can still be booked from Friday, else next week's. */
export function nextWeekend(today: string): StayDates {
  const checkIn = addDays(today, (12 - weekday(today)) % 7)
  return { checkIn, checkOut: addDays(checkIn, 2) }
}

/** "January 2027" */
export const monthText = (date: string) =>
  `${text.dates.months[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`

/** "Friday 1 January 2027" */
export const dayText = (date: string) =>
  `${text.dates.weekdays[weekday(date)]} ${Number(date.slice(8))} ${monthText(date)}`

/** "11 – 13 Jan" or "30 Jan – 2 Feb", with the year once it could be mistaken for a nearer one. */
export function stayText({ checkIn, checkOut }: StayDates, today: string): string {
  const month = (date: string) => text.dates.monthsShort[Number(date.slice(5, 7)) - 1]
  const from = `${Number(checkIn.slice(8))}${checkIn.slice(0, 7) === checkOut.slice(0, 7) ? '' : ` ${month(checkIn)}`}`
  const year = daysBetween(today, checkIn) > 300 ? ` ${checkOut.slice(0, 4)}` : ''
  return `${from} – ${Number(checkOut.slice(8))} ${month(checkOut)}${year}`
}

export const nightsText = (nights: number) =>
  fill(nights === 1 ? text.dates.night : text.dates.nights, { count: nights })

export const guestsText = (count: number) =>
  fill(count === 1 ? text.guestCount.one : text.guestCount.other, { count })
