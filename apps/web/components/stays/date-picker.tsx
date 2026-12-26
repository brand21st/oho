'use client'

import { addDays, daysBetween } from '@easybook/domain'
import { X } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { nightsText, type StayDates, stayText } from '@/lib/dates'
import { text } from '@/lib/text'
import type { Calendar as CalendarView, Draft } from './calendar'

/** Fetched when someone reaches for the field, so other visitors never download it. */
const loadCalendar = () => import('./calendar')

// Opening tries again, so a failure here can be ignored.
const warmUp = () => void loadCalendar().catch(() => {})

const NO_DATES: Draft = { checkIn: null, checkOut: null }
const GAP = 8 // pixels between the field and the calendar

/** A field that opens a calendar: under the field on wide screens, a sheet from below on phones. */
export function DatePicker(props: {
  today: string
  value: StayDates | null
  onChange(dates: StayDates | null): void
  className: string
}) {
  const { today, value, onChange, className } = props
  const field = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const [Calendar, setCalendar] = useState<typeof CalendarView | null>(null)
  const [months, setMonths] = useState(0) // 0 while closed
  const [draft, setDraft] = useState<Draft>(NO_DATES)
  const { checkIn, checkOut } = draft

  async function open() {
    const loaded = await loadCalendar()
    if (dialog.current?.open) return // a second press while it loaded
    const wide = matchMedia('(min-width: 48rem)').matches
    flushSync(() => {
      setCalendar(() => loaded.Calendar)
      setDraft(value ?? NO_DATES)
      setMonths(wide ? 2 : 1)
    })
    const box = dialog.current
    if (!box || !field.current) return
    box.showModal()
    if (wide) {
      const page = document.documentElement
      const { clientHeight } = page
      // Without the space kept for the scrollbar, which clientWidth would include.
      const { width } = page.getBoundingClientRect()
      const under = () => (field.current?.getBoundingClientRect().bottom ?? 0) + GAP
      const lowest = Math.max(clientHeight - box.offsetHeight, 0)
      if (under() > lowest) scrollBy({ top: under() - lowest, behavior: 'instant' })
      box.style.setProperty('--top', `${Math.min(under(), lowest)}px`)
      const at = field.current.getBoundingClientRect()
      const left = Math.min(at.left, width - box.offsetWidth - GAP)
      box.style.setProperty('--left', `${Math.max(left, GAP)}px`)
    }
    box.querySelector<HTMLElement>('[data-date][tabindex="0"]')?.focus()
  }

  function pick(date: string) {
    if (!checkIn || checkOut || date <= checkIn) {
      setDraft({ checkIn: date, checkOut: null })
      return
    }
    setDraft({ checkIn, checkOut: date })
    onChange({ checkIn, checkOut: date })
    dialog.current?.close()
  }

  function closed() {
    setMonths(0)
    // Leaving with only an arrival chosen means the shortest stay.
    if (checkIn && !checkOut) onChange({ checkIn, checkOut: addDays(checkIn, 1) })
  }

  return (
    <>
      <button
        ref={field}
        type="button"
        aria-haspopup="dialog"
        onClick={open}
        onPointerEnter={warmUp}
        onFocus={warmUp}
        className={`flex flex-col text-left ${className}`}
      >
        <span className="block text-sm font-medium text-leaf">{text.dates.label}</span>
        <span
          className={`block h-9 text-lg leading-9 whitespace-nowrap ${value ? '' : 'text-leaf'}`}
        >
          {value ? stayText(value, today) : text.dates.add}
        </span>
      </button>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Escape already closes a dialog */}
      <dialog
        ref={dialog}
        aria-labelledby={title}
        onClose={closed}
        onClick={(event) => event.target === event.currentTarget && dialog.current?.close()}
        className="date-dialog"
      >
        {Calendar && months > 0 && (
          <div className="p-4 md:p-6">
            <div className="mb-2 flex items-center">
              <h2
                id={title}
                aria-live="polite"
                className="grow text-2xl font-semibold tracking-tight"
              >
                {checkIn && !checkOut ? text.dates.pickOut : text.dates.pickIn}
              </h2>
              <button
                type="button"
                aria-label={text.dates.close}
                onClick={() => dialog.current?.close()}
                className="grid size-11 place-items-center rounded-full hover:bg-mist"
              >
                <X className="size-6" aria-hidden="true" />
              </button>
            </div>
            <Calendar today={today} months={months} draft={draft} onPick={pick} />
            <div className="flex min-h-11 items-center justify-between gap-4">
              <p className="text-leaf">
                {checkIn && checkOut
                  ? `${stayText({ checkIn, checkOut }, today)}, ${nightsText(daysBetween(checkIn, checkOut))}`
                  : text.dates.hint}
              </p>
              {(checkIn || value) && (
                <button
                  type="button"
                  onClick={() => {
                    flushSync(() => setDraft(NO_DATES))
                    onChange(null)
                    dialog.current?.close()
                  }}
                  className="min-h-11 shrink-0 rounded-sm px-2 font-medium underline decoration-marigold decoration-2 underline-offset-4 hover:decoration-4"
                >
                  {text.dates.clear}
                </button>
              )}
            </div>
          </div>
        )}
      </dialog>
    </>
  )
}
