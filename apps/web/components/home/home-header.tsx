'use client'

import { Building2, Compass, Heart, House, type LucideIcon, MapPin, TreePalm } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useKeptStays } from '@/lib/kept-stays'
import { EMPTY_SEARCH } from '@/lib/search'
import { fill, text } from '@/lib/text'
import { BrandLink } from '../brand-link'
import { SearchBar } from '../stays/search-bar'
import { KINDS } from './home-feed'
import { useHomeKind } from './home-kind'

export interface Place {
  city: string
  state: string
  count: number
}
const ICONS: Record<string, LucideIcon> = {
  all: Compass,
  hotel: Building2,
  resort: TreePalm,
  homestay: House,
}
const SCROLLED = 40 // pixels before the header shrinks

/**
 * Tabs and a search pill. On wide screens they shrink into one small pill once the page scrolls; the
 * outer height stays the same, so the page below never jumps.
 */
export function HomeHeader({ today, places }: { today: string; places: Place[] }) {
  const { kind, setKind } = useHomeKind()
  const saved = useKeptStays('saved').length
  const [compact, setCompact] = useState(false)

  useEffect(() => {
    const look = () => setCompact(scrollY > SCROLLED)
    look()
    addEventListener('scroll', look, { passive: true })
    return () => removeEventListener('scroll', look)
  }, [])

  function choose(next: (typeof KINDS)[number]) {
    setKind(next)
    if (compact) scrollTo({ top: 0 })
  }

  return (
    <header className="home-header" data-compact={compact}>
      <div className="home-header-bar">
        <div className="home-header-grid mx-auto max-w-[90rem] px-4 sm:px-8">
          <div className="[grid-area:brand]">
            <BrandLink short />
          </div>
          <fieldset aria-label={text.kinds.label} className="home-tabs [grid-area:tabs]">
            {KINDS.map((option) => {
              const Icon = ICONS[option ?? 'all'] ?? Compass
              return (
                <button
                  key={option ?? 'all'}
                  type="button"
                  aria-pressed={kind === option}
                  onClick={() => choose(option)}
                  className="home-tab"
                >
                  <Icon className="size-5 lg:size-6" strokeWidth={1.75} aria-hidden="true" />
                  {option ? text.kinds[option] : text.kinds.all}
                </button>
              )
            })}
          </fieldset>
          <div className="home-search min-w-0 [grid-area:search]">
            <SearchBar
              pill
              compact={compact}
              search={EMPTY_SEARCH}
              today={today}
              suggest={(where, pick) => <Places places={places} where={where} pick={pick} />}
            />
          </div>
          <Link
            href="/saved"
            className="inline-flex min-h-11 items-center gap-2 justify-self-end rounded-full px-4 font-medium [grid-area:saved] hover:bg-mist max-lg:hidden"
          >
            <Heart className="size-5" aria-hidden="true" />
            {saved > 0 ? fill(text.saved.count, { count: saved }) : text.saved.title}
          </Link>
        </div>
      </div>
    </header>
  )
}

/** Places that have stays, narrowed down while typing. */
function Places(props: { places: Place[]; where: string; pick(where: string): void }) {
  const { places, where, pick } = props
  const typed = where.trim().toLowerCase()
  const found = places.filter(({ city, state }) =>
    `${city}, ${state}`.toLowerCase().includes(typed),
  )
  if (found.length === 0) return null
  return (
    <div className="suggest-panel">
      <p className="px-3 pt-1 pb-2 text-sm font-medium text-leaf">{text.search.suggested}</p>
      <ul>
        {found.map(({ city, state, count }) => (
          <li key={city}>
            <button
              type="button"
              onClick={() => pick(city)}
              className="flex min-h-14 w-full items-center gap-4 rounded-xl px-3 py-2 text-left hover:bg-mist"
            >
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-mist">
                <MapPin className="size-5" aria-hidden="true" />
              </span>
              <span>
                <span className="block font-medium">
                  {city === state ? city : `${city}, ${state}`}
                </span>
                <span className="block text-sm text-leaf">
                  {fill(count === 1 ? text.places.one : text.places.other, { count })}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
