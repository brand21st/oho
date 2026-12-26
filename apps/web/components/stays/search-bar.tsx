'use client'

import { Search as SearchIcon, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { type FormEvent, useId, useRef, useState, useTransition } from 'react'
import { flushSync } from 'react-dom'
import { guestsText, stayText } from '@/lib/dates'
import { type Search, searchDates, searchEntries, staysPath, USUAL_GUESTS } from '@/lib/search'
import { fill, text } from '@/lib/text'
import { DatePicker } from './date-picker'
import { GuestCount } from './guest-count'

/** `docked` is the slim one in the header of the results page. */
export function SearchBar(props: { search: Search; today: string; docked?: boolean }) {
  const { search, today, docked = false } = props
  const router = useRouter()
  const id = useId()
  const [where, setWhere] = useState(search.where)
  const [guests, setGuests] = useState(search.guests ?? USUAL_GUESTS)
  const [dates, setDates] = useState(searchDates(search))
  const [open, setOpen] = useState(false) // small screens only; wider screens always show the form
  const summary = useRef<HTMLButtonElement>(null)
  const whereField = useRef<HTMLInputElement>(null)
  const [searching, startSearch] = useTransition()

  const pad = docked ? 'pt-2 pb-1' : 'pt-3 pb-2'
  const summaryText = fill(dates ? text.search.summaryDates : text.search.summary, {
    where: where || text.search.anywhere,
    dates: dates ? stayText(dates, today) : '',
    guests: guestsText(guests),
  })

  // A new place or date starts a new list of places to filter by, and its own prices.
  const next: Search = {
    ...search,
    where: where.trim(),
    guests,
    checkIn: dates?.checkIn ?? null,
    checkOut: dates?.checkOut ?? null,
    city: [],
    min: null,
    max: null,
    page: 1,
  }

  /** The button that was pressed disappears, so focus moves to what replaces it. */
  function show(form: boolean) {
    flushSync(() => setOpen(form))
    const target = form ? whereField : summary
    target.current?.focus()
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    startSearch(() => router.push(staysPath(next)))
  }

  return (
    <search
      className={`search-dock block text-ink ${docked ? 'min-w-0 grow' : 'sticky top-2 z-20 mx-auto -mt-9 max-w-[90rem] px-4 sm:px-8'}`}
      aria-label={text.search.label}
    >
      <button
        ref={summary}
        type="button"
        aria-expanded={open}
        onClick={() => show(true)}
        className={`${docked ? 'min-h-13' : 'min-h-18'} w-full items-center gap-3 rounded-lg bg-white px-5 text-left shadow-[0_10px_30px_-12px_rgb(11_39_29/0.45)] lg:hidden ${open ? 'hidden' : 'flex'}`}
      >
        <SearchIcon className="size-5 shrink-0" aria-hidden="true" />
        <span className="truncate font-medium">{summaryText}</span>
      </button>

      <form
        action="/stays"
        onSubmit={submit}
        className={`relative rounded-lg bg-white shadow-[0_10px_30px_-12px_rgb(11_39_29/0.45)] lg:grid lg:grid-cols-[1fr_auto_auto_auto] ${open ? 'grid' : 'hidden'}`}
      >
        <div className={`px-5 max-lg:pr-16 ${pad}`}>
          <label htmlFor={`${id}-where`} className="block text-sm font-medium text-leaf">
            {text.search.where}
          </label>
          <input
            ref={whereField}
            id={`${id}-where`}
            name="where"
            value={where}
            onChange={(event) => setWhere(event.target.value)}
            placeholder={text.search.wherePlaceholder}
            maxLength={60}
            autoComplete="off"
            enterKeyHint="search"
            className="h-9 w-full rounded-sm text-lg placeholder:text-leaf"
          />
        </div>
        <DatePicker
          today={today}
          value={dates}
          onChange={setDates}
          className={`border-mist px-5 hover:bg-mist max-lg:border-t lg:min-w-44 lg:border-l ${pad}`}
        />
        <GuestCount
          guests={guests}
          onChange={setGuests}
          className={`border-mist px-5 max-lg:border-t lg:border-l ${pad}`}
        />
        {/* Sent when the form is used before the page's code has loaded. */}
        <div hidden>
          <input type="hidden" name="guests" value={guests} />
          {searchEntries({ ...next, where: '', guests: null }).map(([name, value]) => (
            <input key={name + value} type="hidden" name={name} value={value} />
          ))}
        </div>
        <div className="p-2">
          <button
            type="submit"
            aria-disabled={searching}
            className={`flex h-full w-full items-center justify-center gap-2 rounded-md bg-ink px-8 text-lg font-semibold text-paper hover:bg-ink-deep ${docked ? 'min-h-11' : 'min-h-14'}`}
          >
            <SearchIcon className="size-5" aria-hidden="true" />
            {searching ? text.search.searching : text.search.submit}
          </button>
        </div>
        <button
          type="button"
          aria-label={text.search.close}
          onClick={() => show(false)}
          className="absolute top-2 right-2 grid size-11 place-items-center rounded-full hover:bg-mist lg:hidden"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </form>
    </search>
  )
}
