'use client'

import { AMENITIES, type FilterCounts, PROPERTY_KINDS, STAY_CATEGORIES } from '@easybook/contracts'
import { type ReactNode, useState } from 'react'
import { filterCount, NO_FILTERS } from '@/lib/search'
import { fill, text } from '@/lib/text'
import { useFilters } from './filter-context'
import { PriceFilter } from './price-filter'

const FEW = 6 // options shown before "Show all"

export function FilterPanel({ counts }: { counts: FilterCounts }) {
  const { search, apply } = useFilters()
  const { kind, city, amenity, offer, trending } = search

  const cities = [...new Set([...Object.keys(counts.city), ...city])].sort(
    (a, b) => (counts.city[b] ?? 0) - (counts.city[a] ?? 0) || a.localeCompare(b),
  )
  const amenities = [...new Set([...STAY_CATEGORIES, ...AMENITIES])]

  return (
    <div className="divide-y divide-mist">
      <Group title={text.filters.collections}>
        <Option
          label={search.checkIn ? text.filters.offersDates : text.offers.title}
          count={counts.offer}
          checked={offer}
          onChange={(on) => apply({ offer: on })}
        />
        <Option
          label={text.trending.title}
          count={counts.trending}
          checked={trending}
          onChange={(on) => apply({ trending: on })}
        />
      </Group>
      <Group title={text.filters.price}>
        <PriceFilter />
      </Group>
      <Group title={text.kinds.label}>
        {PROPERTY_KINDS.map((option) => (
          <Option
            key={option}
            label={text.kinds[option]}
            count={counts.kind[option] ?? 0}
            checked={kind.includes(option)}
            onChange={(on) => apply({ kind: toggle(kind, option, on) })}
          />
        ))}
      </Group>
      <Group title={text.filters.places}>
        <LongList
          options={cities}
          chosen={city}
          render={(option) => (
            <Option
              key={option}
              label={option}
              count={counts.city[option] ?? 0}
              checked={city.includes(option)}
              onChange={(on) => apply({ city: toggle(city, option, on) })}
            />
          )}
        />
      </Group>
      <Group title={text.stay.amenities}>
        <LongList
          options={amenities}
          chosen={amenity}
          render={(option) => (
            <Option
              key={option}
              label={text.amenity[option]}
              count={counts.amenity[option] ?? 0}
              checked={amenity.includes(option)}
              onChange={(on) => apply({ amenity: toggle(amenity, option, on) })}
            />
          )}
        />
      </Group>
    </div>
  )
}

const toggle = <T,>(list: T[], value: T, on: boolean) =>
  on ? [...list, value] : list.filter((item) => item !== value)

export function ClearFilters() {
  const { search, apply } = useFilters()
  if (filterCount(search) === 0) return null
  return (
    <button
      type="button"
      onClick={() => apply(NO_FILTERS)}
      className="min-h-11 rounded-sm px-2 font-medium underline decoration-marigold decoration-2 underline-offset-4 hover:decoration-4"
    >
      {text.filters.clear}
    </button>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="py-5">
      <legend className="float-left mb-1 w-full font-display text-lg font-semibold tracking-tight">
        {title}
      </legend>
      <div className="clear-both">{children}</div>
    </fieldset>
  )
}

/** The first few options and every chosen one, until someone asks for all of them. */
function LongList<T extends string>(props: {
  options: T[]
  chosen: T[]
  render(option: T): ReactNode
}) {
  const { options, chosen, render } = props
  const [all, setAll] = useState(false)
  const shown = all ? options : options.filter((option, n) => n < FEW || chosen.includes(option))
  return (
    <>
      {shown.map(render)}
      {options.length > FEW && (
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className="min-h-11 rounded-sm font-medium underline underline-offset-4"
        >
          {all ? text.filters.fewer : fill(text.filters.all, { count: options.length })}
        </button>
      )}
    </>
  )
}

function Option(props: {
  label: string
  count: number
  checked: boolean
  onChange(on: boolean): void
}) {
  const { label, count, checked, onChange } = props
  const none = count === 0 && !checked
  return (
    <label
      className={`flex min-h-11 items-center gap-3 pointer-fine:min-h-9 ${none ? 'text-leaf' : 'cursor-pointer'}`}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={none}
        onChange={(event) => onChange(event.target.checked)}
        className="filter-check"
      />
      <span className="grow">{label}</span>
      <span className="text-sm text-leaf tabular-nums">
        <span className="sr-only">(</span>
        {count}
        <span className="sr-only">)</span>
      </span>
    </label>
  )
}
