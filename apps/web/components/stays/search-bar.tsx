'use client'

import { Search as SearchIcon, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from 'react'
import { flushSync } from 'react-dom'
import { guestsText, stayText } from '@/lib/dates'
import { type Search, searchDates, searchEntries, staysPath, USUAL_GUESTS } from '@/lib/search'
import { fill, text } from '@/lib/text'
import { DatePicker } from './date-picker'
import { GuestCount } from './guest-count'

/**
 * A slim bar in the header of the results page, or a round `pill` on the home page. A `compact` pill
 * shows only its summary on wide screens too, until it is pressed.
 */
export function SearchBar(props: {
  search: Search
  today: string
  pill?: boolean
  compact?: boolean
  /** Places to offer under the first field. Picking one leads on to the dates. */
  suggest?: (where: string, pick: (where: string) => void) => ReactNode
}) {
  const { search, today, pill = false, compact = false, suggest } = props
  const router = useRouter()
  const id = useId()
  const [where, setWhere] = useState(search.where)
  const [guests, setGuests] = useState(search.guests ?? USUAL_GUESTS)
  const [dates, setDates] = useState(searchDates(search))
  const [open, setOpen] = useState(false) // where only the summary shows at first
  const [suggesting, setSuggesting] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const summary = useRef<HTMLButtonElement>(null)
  const whereField = useRef<HTMLInputElement>(null)
  const whereBox = useRef<HTMLDivElement>(null)
  const [searching, startSearch] = useTransition()

  // An opened compact pill closes again when the visitor scrolls on.
  useEffect(() => {
    if (!compact || !open) return
    const from = scrollY
    const look = () => Math.abs(scrollY - from) > 80 && setOpen(false)
    addEventListener('scroll', look, { passive: true })
    return () => removeEventListener('scroll', look)
  }, [compact, open])

  // Closes the suggestions after a click elsewhere, not on blur: on phones they push the other fields
  // down, so closing them while a finger is still pressing would move the button away under it.
  useEffect(() => {
    if (!suggesting) return
    const leave = ({ type, target }: Event) => {
      if (!(target instanceof Element) || whereBox.current?.contains(target)) return
      if (type === 'click' || target.matches(':focus-visible')) setSuggesting(false)
    }
    document.addEventListener('click', leave)
    document.addEventListener('focusin', leave)
    return () => {
      document.removeEventListener('click', leave)
      document.removeEventListener('focusin', leave)
    }
  }, [suggesting])

  const field = `px-5 pt-2 pb-1 ${pill ? 'lg:rounded-full lg:px-7' : ''}`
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

  function pick(place: string) {
    setWhere(place)
    setSuggesting(false)
    const next = form.current?.querySelector<HTMLElement>('[aria-haspopup="dialog"]')
    if (dates) next?.focus()
    else next?.click()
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
    <search className="search-dock block min-w-0 grow text-ink" aria-label={text.search.label}>
      <button
        ref={summary}
        type="button"
        aria-expanded={open}
        onClick={() => show(true)}
        className={`min-h-13 w-full items-center gap-3 bg-white px-5 text-left ${pill ? 'pill justify-center' : 'rounded-lg shadow-[0_10px_30px_-12px_rgb(11_39_29/0.45)]'} ${compact ? 'lg:min-h-12' : 'lg:hidden'} ${open ? 'hidden' : 'flex'}`}
      >
        <SearchIcon className="size-5 shrink-0" aria-hidden="true" />
        <span className="truncate font-medium">
          {pill && !where && !dates ? text.search.start : summaryText}
        </span>
      </button>

      <form
        ref={form}
        data-open={open || undefined}
        action="/stays"
        onSubmit={submit}
        className={`relative bg-white lg:grid-cols-[1fr_auto_auto_auto] ${pill ? 'pill max-lg:rounded-3xl' : 'rounded-lg shadow-[0_10px_30px_-12px_rgb(11_39_29/0.45)]'} ${compact ? '' : 'lg:grid'} ${open ? 'grid' : 'hidden'}`}
      >
        {/* biome-ignore lint/a11y/noStaticElementInteractions: only shows and hides suggestions */}
        <div
          ref={whereBox}
          className={`max-lg:pr-16 ${field} ${pill ? 'lg:hover:bg-mist lg:has-[input:focus-visible]:outline-2 lg:has-[input:focus-visible]:-outline-offset-2 lg:has-[input:focus-visible]:outline-ink' : ''}`}
          onFocus={() => setSuggesting(true)}
          onKeyDown={(event) => event.key === 'Escape' && setSuggesting(false)}
        >
          <label htmlFor={`${id}-where`} className="block text-sm font-medium text-leaf">
            {text.search.where}
          </label>
          <input
            ref={whereField}
            id={`${id}-where`}
            name="where"
            value={where}
            onChange={(event) => {
              setWhere(event.target.value)
              setSuggesting(true)
            }}
            placeholder={text.search.wherePlaceholder}
            maxLength={60}
            autoComplete="off"
            enterKeyHint="search"
            className={`h-9 w-full rounded-sm text-lg placeholder:text-leaf ${pill ? 'outline-none max-lg:rounded-none max-lg:focus-visible:shadow-[0_2px_0_var(--color-ink)]' : ''}`}
          />
          {suggesting && suggest?.(where, pick)}
        </div>
        <DatePicker
          today={today}
          value={dates}
          onChange={setDates}
          className={`border-mist hover:bg-mist max-lg:border-t lg:min-w-44 ${pill ? '' : 'lg:border-l'} ${field}`}
        />
        <GuestCount
          guests={guests}
          onChange={setGuests}
          className={`border-mist max-lg:border-t ${pill ? '' : 'lg:border-l'} ${field}`}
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
            className={`flex h-full min-h-11 w-full items-center justify-center gap-2 text-lg font-semibold ${pill ? 'rounded-full bg-marigold px-7 text-ink-deep hover:bg-ink hover:text-paper' : 'rounded-md bg-ink px-8 text-paper hover:bg-ink-deep'}`}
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
