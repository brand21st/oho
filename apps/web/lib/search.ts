import {
  AMENITIES,
  type AmenityKey,
  MAX_SEARCH_GUESTS,
  PROPERTY_KINDS,
  type PropertyKind,
  STAY_SORTS,
  type StaySort,
} from '@easybook/contracts'
import { readStay } from './dates'

/** Used until the visitor says how many they are. */
export const USUAL_GUESTS = 2

/** Everything the address of the results page can hold. Prices are in rupees. */
export interface Search {
  where: string
  guests: number | null
  /** Both dates are set, or neither. */
  checkIn: string | null
  checkOut: string | null
  kind: PropertyKind[]
  city: string[]
  amenity: AmenityKey[]
  offer: boolean
  trending: boolean
  min: number | null
  max: number | null
  sort: StaySort
  page: number
}

export const NO_FILTERS = {
  kind: [],
  city: [],
  amenity: [],
  offer: false,
  trending: false,
  min: null,
  max: null,
  page: 1,
} satisfies Partial<Search>

export const EMPTY_SEARCH: Search = {
  where: '',
  guests: null,
  checkIn: null,
  checkOut: null,
  ...NO_FILTERS,
  sort: 'recommended',
}

type Params = Record<string, string | string[] | undefined>

/**
 * Reads the page address. Anything unusable is ignored, so an edited link never breaks the page, and
 * an old link whose dates have passed still finds stays.
 */
export function parseSearch(params: Params, today: string): Search {
  const all = (name: string) =>
    [params[name] ?? []].flat().map((value) => value.replaceAll('\0', '').trim())
  const one = (name: string) => all(name)[0] ?? ''
  const number = (name: string, most: number) => {
    const value = /^\d{1,7}$/.test(one(name)) ? Number(one(name)) : 0
    return value >= 1 && value <= most ? value : null
  }
  const chosen = <T extends string>(options: readonly T[], name: string) =>
    options.filter((option) => all(name).includes(option))
  const min = number('min', 9_999_999)
  const max = number('max', 9_999_999)
  const stay = readStay(one('checkIn'), one('checkOut'), today)
  return {
    where: one('where').slice(0, 60),
    guests: number('guests', MAX_SEARCH_GUESTS) ?? (stay && USUAL_GUESTS),
    checkIn: stay?.checkIn ?? null,
    checkOut: stay?.checkOut ?? null,
    kind: chosen(PROPERTY_KINDS, 'kind'),
    city: [...new Set(all('city'))].filter((city) => city && city.length <= 60).slice(0, 40),
    amenity: chosen(AMENITIES, 'amenity'),
    offer: one('offer') === '1',
    trending: one('trending') === '1',
    ...(min && max && min > max ? { min: null, max: null } : { min, max }),
    sort: STAY_SORTS.find((sort) => sort === one('sort')) ?? 'recommended',
    page: number('page', 99) ?? 1,
  }
}

/** The search as address parts, with everything that is not set left out. */
export function searchEntries(search: Partial<Search>): [string, string][] {
  const { where, guests, checkIn, checkOut, kind, city, amenity } = search
  const { offer, trending, min, max, sort, page } = search
  const entries: [string, string | number | false | null | undefined][] = [
    ['where', where],
    ['guests', guests],
    ['checkIn', checkIn],
    ['checkOut', checkOut],
    ...(kind ?? []).map((value): [string, string] => ['kind', value]),
    ...(city ?? []).map((value): [string, string] => ['city', value]),
    ...(amenity ?? []).map((value): [string, string] => ['amenity', value]),
    ['offer', offer && 1],
    ['trending', trending && 1],
    ['min', min],
    ['max', max],
    ['sort', sort !== 'recommended' && sort],
    ['page', page !== 1 && page],
  ]
  return entries.flatMap(([name, value]) => (value ? [[name, String(value)]] : []))
}

/** `?where=…&kind=…`, or an empty string. */
export function searchQuery(search: Partial<Search>): string {
  const query = new URLSearchParams(searchEntries(search))
  return query.size > 0 ? `?${query}` : ''
}

export const staysPath = (search: Partial<Search>) => `/stays${searchQuery(search)}`

/** One stay, with the dates and guests carried over from the search. */
export const stayPath = (
  slug: string,
  { guests, checkIn, checkOut }: Partial<Pick<Search, 'guests' | 'checkIn' | 'checkOut'>>,
) => `/stays/${slug}${searchQuery({ guests, checkIn, checkOut })}`

/** All photos of a stay. Dates and guests come along, so the way back keeps them. */
export const photosPath = (slug: string, search: Parameters<typeof stayPath>[1]) =>
  stayPath(`${slug}/photos`, search)

/** The chosen dates of a search, if there are any. */
export const searchDates = ({ checkIn, checkOut }: Search) =>
  checkIn && checkOut ? { checkIn, checkOut } : null

/** How many filters are on. A price range counts once. */
export function filterCount(search: Search): number {
  const { kind, city, amenity, offer, trending, min, max } = search
  return (
    kind.length +
    city.length +
    amenity.length +
    Number(offer) +
    Number(trending) +
    Number(min !== null || max !== null)
  )
}
