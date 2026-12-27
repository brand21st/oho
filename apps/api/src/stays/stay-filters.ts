import type { AmenityKey, FilterCounts, PropertyKind, StaySort } from '@easybook/contracts'
import type { SearchRow } from './stays.service.js'

/** An empty list means "any". Prices are in paise. */
export interface StayFilters {
  kind: PropertyKind[]
  city: string[]
  amenity: AmenityKey[]
  offer: boolean
  trending: boolean
  min?: number
  max?: number
  sort: StaySort
}

/** The price on the card: tonight's offer, or the lowest of the next 60 days. */
const shownPaise = (row: SearchRow) => Number(row.offer_paise ?? row.from_paise)

/** Kinds and cities widen the list, amenities narrow it. */
export function matches(row: SearchRow, filters: StayFilters): boolean {
  const { kind, city, amenity, offer, trending, min, max } = filters
  const paise = shownPaise(row)
  return (
    (kind.length === 0 || kind.includes(row.kind)) &&
    (city.length === 0 || city.includes(row.city)) &&
    amenity.every((key) => row.amenities.includes(key)) &&
    (!offer || row.offer_paise !== null) &&
    (!trending || row.trending) &&
    (min === undefined || paise >= min) &&
    (max === undefined || paise <= max)
  )
}

export function countOptions(rows: SearchRow[], filters: StayFilters): FilterCounts {
  const having = (change: Partial<StayFilters>) =>
    rows.filter((row) => matches(row, { ...filters, ...change }))
  return {
    offer: having({ offer: true }).length,
    trending: having({ trending: true }).length,
    kind: tally(having({ kind: [] }).map((row) => row.kind)),
    city: tally(having({ city: [] }).map((row) => row.city)),
    amenity: tally(having({}).flatMap((row) => row.amenities)),
  }
}

function tally(values: string[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const value of values) counts[value] = (counts[value] ?? 0) + 1
  return counts
}

/** Stays that tie keep the mixed order they came in. */
export function sortStays(rows: SearchRow[], sort: StaySort): SearchRow[] {
  const recommended = (row: SearchRow) =>
    Number(row.offer_paise !== null) * 2 + Number(row.trending)
  const order: Record<StaySort, (a: SearchRow, b: SearchRow) => number> = {
    recommended: (a, b) => recommended(b) - recommended(a),
    popular: (a, b) => b.views - a.views,
    price_low: (a, b) => shownPaise(a) - shownPaise(b),
    price_high: (a, b) => shownPaise(b) - shownPaise(a),
  }
  return rows.toSorted(order[sort])
}
