'use client'

import { addDays, daysBetween, MAX_DAYS_AHEAD, MAX_NIGHTS } from '@easybook/domain'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { type KeyboardEvent, useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { addMonths, daysInMonth, dayText, monthStart, monthText, weekday } from '@/lib/dates'
import { fill, text } from '@/lib/text'

export interface Draft {
  checkIn: string | null
  checkOut: string | null
}

/** One or two months to pick a check-in and then a check-out from, by pointer or arrow keys. */
export function Calendar(props: {
  today: string
  months: number
  draft: Draft
  onPick(date: string): void
}) {
  const { today, months, draft, onPick } = props
  const { checkIn, checkOut } = draft
  const [first, setFirst] = useState(monthStart(checkIn ?? today))
  const [cursor, setCursor] = useState(checkIn ?? today)
  const [pointed, setPointed] = useState<string | null>(null)
  const grids = useRef<HTMLDivElement>(null)

  const leaving = checkIn !== null && checkOut === null // the next press is the check-out
  const latest = leaving ? addDays(checkIn, MAX_NIGHTS) : addDays(today, MAX_DAYS_AHEAD)
  const end = checkOut ?? (leaving && pointed !== null && pointed > checkIn ? pointed : null)
  const shown = Array.from({ length: months }, (_, n) => addMonths(first, n))
  const afterLast = addMonths(first, months)
  // One day takes part in the Tab order; the arrow keys reach the others.
  const inView = cursor >= first && cursor < afterLast
  const tabStop = inView ? cursor : within(first, today, latest)

  function onKeyDown(event: KeyboardEvent) {
    const from = (event.target as HTMLElement).dataset.date
    const next = from && step(from, event.key)
    if (!next) return
    event.preventDefault()
    const to = within(next, today, latest)
    flushSync(() => {
      setCursor(to)
      setPointed(to)
      if (to < first) setFirst(monthStart(to))
      if (to >= afterLast) setFirst(addMonths(monthStart(to), 1 - months))
    })
    grids.current?.querySelector<HTMLElement>(`[data-date="${to}"]`)?.focus()
  }

  return (
    <div className="relative">
      <Turn
        label={text.dates.previous}
        icon={ChevronLeft}
        side="left-0"
        disabled={first <= monthStart(today)}
        onClick={() => setFirst(addMonths(first, -1))}
      />
      <Turn
        label={text.dates.next}
        icon={ChevronRight}
        side="right-0"
        disabled={afterLast > latest}
        onClick={() => setFirst(addMonths(first, 1))}
      />
      {/* biome-ignore lint/a11y/noStaticElementInteractions: listens for keys pressed on the days */}
      <div
        ref={grids}
        onKeyDown={onKeyDown}
        onPointerLeave={() => setPointed(null)}
        className="flex justify-center gap-8"
      >
        {shown.map((month) => (
          <Month
            key={month}
            month={month}
            render={(date) => {
              const edge = date === checkIn || date === end
              const between = checkIn !== null && end !== null && date > checkIn && date < end
              const role = date === checkIn ? 'in' : date === checkOut ? 'out' : null
              return (
                <td
                  key={date}
                  className={`p-0 ${between ? 'bg-mist' : ''} ${date === checkIn && end ? 'rounded-l-md bg-mist' : ''} ${date === end ? 'rounded-r-md bg-mist' : ''}`}
                >
                  <button
                    type="button"
                    data-date={date}
                    tabIndex={date === tabStop ? 0 : -1}
                    disabled={date < today || date > latest}
                    aria-pressed={role !== null}
                    aria-current={date === today ? 'date' : undefined}
                    aria-label={
                      role ? fill(text.dates[role], { date: dayText(date) }) : dayText(date)
                    }
                    onPointerEnter={() => setPointed(date)}
                    onClick={() => {
                      setCursor(date)
                      onPick(date)
                    }}
                    className={`grid size-11 place-items-center rounded-md tabular-nums disabled:cursor-default disabled:text-leaf disabled:opacity-45 ${edge ? 'bg-ink font-semibold text-paper' : 'enabled:hover:bg-ink enabled:hover:text-paper'} ${date === today ? 'underline decoration-marigold decoration-[3px] underline-offset-4' : ''}`}
                  >
                    {Number(date.slice(8))}
                  </button>
                </td>
              )
            }}
          />
        ))}
      </div>
    </div>
  )
}

const within = (date: string, from: string, to: string) => {
  if (date < from) return from
  return date > to ? to : date
}

function step(date: string, key: string): string | null {
  switch (key) {
    case 'ArrowLeft':
      return addDays(date, -1)
    case 'ArrowRight':
      return addDays(date, 1)
    case 'ArrowUp':
      return addDays(date, -7)
    case 'ArrowDown':
      return addDays(date, 7)
    case 'Home':
      return addDays(date, -weekday(date))
    case 'End':
      return addDays(date, 6 - weekday(date))
    case 'PageUp':
      return addMonths(date, -1)
    case 'PageDown':
      return addMonths(date, 1)
    default:
      return null
  }
}

function Month({ month, render }: { month: string; render(date: string): React.ReactNode }) {
  const id = useId()
  const before = weekday(month)
  const days = daysInMonth(month)
  const weeks = Array.from({ length: Math.ceil((before + days) / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => addDays(month, week * 7 + day - before)),
  )
  return (
    <div className="min-h-88">
      <h3
        id={id}
        aria-live="polite"
        className="grid h-11 place-items-center text-lg font-semibold tracking-tight"
      >
        {monthText(month)}
      </h3>
      <table
        aria-labelledby={id}
        className="border-separate border-spacing-x-0 border-spacing-y-0.5"
      >
        <thead>
          <tr>
            {text.dates.weekdays.map((name, n) => (
              <th key={name} scope="col" abbr={name} className="h-8 text-sm font-medium text-leaf">
                {text.dates.weekdaysShort[n]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((date) => {
                const n = daysBetween(month, date)
                return n < 0 || n >= days ? <td key={date} /> : render(date)
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Turn(props: {
  label: string
  icon: typeof ChevronLeft
  side: string
  disabled: boolean
  onClick(): void
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      aria-disabled={props.disabled}
      onClick={() => !props.disabled && props.onClick()}
      className={`absolute top-0 ${props.side} grid size-11 place-items-center rounded-full hover:bg-mist aria-disabled:cursor-default aria-disabled:opacity-35 aria-disabled:hover:bg-transparent`}
    >
      <props.icon className="size-5" aria-hidden="true" />
    </button>
  )
}
