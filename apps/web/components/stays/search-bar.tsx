'use client'

import { MAX_SEARCH_GUESTS } from '@easybook/contracts'
import { Minus, Plus, Search as SearchIcon, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { type FormEvent, useId, useRef, useState, useTransition } from 'react'
import { flushSync } from 'react-dom'
import { type Search, searchEntries, staysPath } from '@/lib/search'
import { fill, text } from '@/lib/text'

const USUAL_GUESTS = 2

/** `docked` is the slim one in the header of the results page. */
export function SearchBar({ search, docked = false }: { search: Search; docked?: boolean }) {
  const router = useRouter()
  const id = useId()
  const [where, setWhere] = useState(search.where)
  const [guests, setGuests] = useState(search.guests ?? USUAL_GUESTS)
  const [open, setOpen] = useState(false) // phones only; wider screens always show the form
  const summary = useRef<HTMLButtonElement>(null)
  const whereField = useRef<HTMLInputElement>(null)
  const [searching, startSearch] = useTransition()

  const guestText = fill(guests === 1 ? text.guestCount.one : text.guestCount.other, {
    count: guests,
  })

  // A new place starts a new list of places to filter by, and its own prices.
  const kept: Search = { ...search, city: [], min: null, max: null, page: 1 }

  /** The button that was pressed disappears, so focus moves to what replaces it. */
  function show(form: boolean) {
    flushSync(() => setOpen(form))
    const next = form ? whereField : summary
    next.current?.focus()
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    startSearch(() => router.push(staysPath({ ...kept, where: where.trim(), guests })))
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
        className={`${docked ? 'min-h-13' : 'min-h-18'} w-full items-center gap-3 rounded-lg bg-white px-5 text-left shadow-[0_10px_30px_-12px_rgb(11_39_29/0.45)] sm:hidden ${open ? 'hidden' : 'flex'}`}
      >
        <SearchIcon className="size-5 shrink-0" aria-hidden="true" />
        <span className="truncate font-medium">
          {fill(text.search.summary, { where: where || text.search.anywhere, guests: guestText })}
        </span>
      </button>

      <form
        action="/stays"
        onSubmit={submit}
        className={`relative rounded-lg bg-white shadow-[0_10px_30px_-12px_rgb(11_39_29/0.45)] sm:grid sm:grid-cols-[1fr_auto_auto] ${open ? 'grid' : 'hidden'}`}
      >
        <div className={`px-5 max-sm:pr-16 ${docked ? 'pt-2 pb-1' : 'pt-3 pb-2'}`}>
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
        <fieldset
          className={`border-mist px-5 max-sm:border-t sm:border-l ${docked ? 'pt-2 pb-1' : 'pt-3 pb-2'}`}
        >
          <legend className="float-left text-sm font-medium text-leaf">{text.search.guests}</legend>
          <div className="clear-both -mx-3 -mt-1 flex items-center">
            <Step
              label={text.search.fewer}
              icon={Minus}
              disabled={guests <= 1}
              onClick={() => setGuests(guests - 1)}
            />
            <output className="w-8 text-center text-lg tabular-nums" aria-live="polite">
              {guests}
            </output>
            <Step
              label={text.search.more}
              icon={Plus}
              disabled={guests >= MAX_SEARCH_GUESTS}
              onClick={() => setGuests(guests + 1)}
            />
          </div>
          <input type="hidden" name="guests" value={guests} />
          {searchEntries({ ...kept, where: '', guests: null }).map(([name, value]) => (
            <input key={name + value} type="hidden" name={name} value={value} />
          ))}
        </fieldset>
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
          className="absolute top-2 right-2 grid size-11 place-items-center rounded-full hover:bg-mist sm:hidden"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </form>
    </search>
  )
}

function Step(props: { label: string; icon: typeof Plus; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      className="grid size-11 place-items-center rounded-full hover:bg-mist disabled:cursor-default disabled:opacity-35 disabled:hover:bg-transparent"
    >
      <props.icon className="size-5" aria-hidden="true" />
    </button>
  )
}
