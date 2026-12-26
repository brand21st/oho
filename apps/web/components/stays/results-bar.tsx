'use client'

import { STAY_SORTS, type StaySort } from '@easybook/contracts'
import { ArrowRight, ChevronDown, X } from 'lucide-react'
import { useId } from 'react'
import type { Search } from '@/lib/search'
import { fill, formatRupees, text } from '@/lib/text'
import { useFilters } from './filter-context'
import { ClearFilters } from './filter-panel'

export function SortSelect() {
  const { search, apply } = useFilters()
  const id = useId()
  return (
    <div className="flex items-center gap-3">
      <label htmlFor={id} className="text-leaf">
        {text.sort.label}
      </label>
      <div className="relative">
        <select
          id={id}
          value={search.sort}
          onChange={(event) => apply({ sort: event.target.value as StaySort })}
          className="min-h-11 cursor-pointer appearance-none rounded-full border border-leaf bg-white pr-10 pl-4 font-medium"
        >
          {STAY_SORTS.map((sort) => (
            <option key={sort} value={sort}>
              {text.sort[sort]}
            </option>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute top-1/2 right-3 size-5 -translate-y-1/2"
          aria-hidden="true"
        />
      </div>
    </div>
  )
}

/** Points to real offers. It goes away once they are filtered, or when there are none. */
export function OfferStrip({ count }: { count: number }) {
  const { search, apply } = useFilters()
  if (search.offer || count === 0) return null
  const { offerOne, offerOther, offerOneDates, offerOtherDates } = text.filters
  const [one, other] = search.checkIn ? [offerOneDates, offerOtherDates] : [offerOne, offerOther]
  return (
    <button
      type="button"
      onClick={() => apply({ offer: true })}
      className="group mt-5 flex min-h-14 w-full items-center gap-4 rounded-[1.25rem] bg-mist px-5 py-3 text-left"
    >
      <span className="grow font-medium">{fill(count === 1 ? one : other, { count })}</span>
      <span className="inline-flex shrink-0 items-center gap-1.5 font-semibold underline-offset-4 group-hover:underline">
        {text.filters.offerShow}
        <ArrowRight
          className="size-5 motion-safe:transition-transform motion-safe:group-hover:translate-x-1"
          aria-hidden="true"
        />
      </span>
    </button>
  )
}

/** Every filter that is on, each with one press to take it off. */
export function ActiveFilters() {
  const { search, apply } = useFilters()
  const chips = activeFilters(search)
  if (chips.length === 0) return null
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      {chips.map(({ label, without }) => (
        <button
          key={label}
          type="button"
          aria-label={fill(text.filters.remove, { name: label })}
          onClick={() => apply(without)}
          className="filter-chip"
        >
          {label}
          <X className="size-4" aria-hidden="true" />
        </button>
      ))}
      <ClearFilters />
    </div>
  )
}

function activeFilters(search: Search): { label: string; without: Partial<Search> }[] {
  const { kind, city, amenity, offer, trending, min, max } = search
  return [
    ...(offer
      ? [
          {
            label: search.checkIn ? text.filters.offersDates : text.offers.title,
            without: { offer: false },
          },
        ]
      : []),
    ...(trending ? [{ label: text.trending.title, without: { trending: false } }] : []),
    ...(min !== null || max !== null
      ? [{ label: priceLabel(min, max), without: { min: null, max: null } }]
      : []),
    ...kind.map((key) => ({
      label: text.kinds[key],
      without: { kind: kind.filter((other) => other !== key) },
    })),
    ...city.map((key) => ({
      label: key,
      without: { city: city.filter((other) => other !== key) },
    })),
    ...amenity.map((key) => ({
      label: text.amenity[key],
      without: { amenity: amenity.filter((other) => other !== key) },
    })),
  ]
}

function priceLabel(min: number | null, max: number | null): string {
  if (min === null) return fill(text.filters.upTo, { max: formatRupees(max ?? 0) })
  if (max === null) return fill(text.filters.over, { min: formatRupees(min) })
  return fill(text.filters.range, { min: formatRupees(min), max: formatRupees(max) })
}
