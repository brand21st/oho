export const PROPERTY_KINDS = ['hotel', 'resort', 'homestay'] as const
export type PropertyKind = (typeof PROPERTY_KINDS)[number]

export const AMENITIES = [
  'wifi',
  'breakfast',
  'pool',
  'air_conditioning',
  'hot_water',
  'parking',
  'restaurant',
  'kitchen',
  'garden',
  'mountain_view',
  'sea_view',
  'water_view',
  'bonfire',
  'ayurveda',
  'workspace',
  'power_backup',
  'heritage',
] as const
export type AmenityKey = (typeof AMENITIES)[number]

/** Amenities people browse by, in the order they are shown. */
export const STAY_CATEGORIES = [
  'sea_view',
  'mountain_view',
  'water_view',
  'pool',
  'heritage',
  'garden',
] as const satisfies readonly AmenityKey[]
export type StayCategory = (typeof STAY_CATEGORIES)[number]

export const MAX_SEARCH_GUESTS = 30

export const STAY_SORTS = ['recommended', 'popular', 'price_low', 'price_high'] as const
export type StaySort = (typeof STAY_SORTS)[number]
/** The results page shows this many stays, and as many again each time someone asks for more. */
export const STAYS_PER_PAGE = 20

/** Whether a page address can belong to a stay. "prices" and "search" are addresses of their own in the API. */
export const isStaySlug = (slug: string) =>
  /^[a-z0-9-]{1,80}$/.test(slug) && !['prices', 'search'].includes(slug)

export interface StayPhoto {
  path: string
  alt: string
  width: number
  height: number
}

/** Part of a property that has photos of its own, named by the owner. */
export interface PhotoSpace {
  name: string
  details: string
  /** Places in the stay's `photos`, from 0. */
  photos: number[]
}

/** What a card and a stay's own page both show. */
export interface StaySummary {
  slug: string
  name: string
  kind: PropertyKind
  city: string
  state: string
  maxGuests: number
  photos: StayPhoto[]
  isDemo: boolean
  amenities: AmenityKey[]
}

export interface StayCard extends StaySummary {
  /** Among the most viewed stays of the last 7 days. */
  trending: boolean
  /** A room costs less than usual, tonight or on the chosen dates. Prices come with StayPrice. */
  hasOffer: boolean
}

/** How many stays each filter option would show, given the filters chosen in the other groups. */
export interface FilterCounts {
  offer: number
  trending: number
  kind: Partial<Record<PropertyKind, number>>
  city: Record<string, number>
  amenity: Partial<Record<AmenityKey, number>>
}

export interface StayResults {
  stays: StayCard[]
  total: number
  counts: FilterCounts
}

export interface StayRoom {
  listingId: string
  name: string
  description: string
  wholeProperty: boolean
  maxAdults: number
  maxChildren: number
}

export interface StayDetail extends StaySummary {
  description: string
  checkInTime: string
  checkOutTime: string
  rooms: StayRoom[]
  /** Photos in no space are left out here. */
  spaces: PhotoSpace[]
}

/** Tonight's price where it is at least 5% below the usual one and a room is free. */
export interface TonightOffer {
  paise: number
  usualPaise: number
}

/** What the chosen dates cost. A nightly price is the average, rounded up to a whole rupee. */
export interface DatedPrice {
  nights: number
  totalPaise: number
  perNightPaise: number
  /** Set when the stay costs at least 5% less than it usually does. */
  usualPerNightPaise: number | null
}

/**
 * `fromPaise` is the lowest nightly price in the next 60 days. With dates it is the nightly price of
 * that stay, `dated` has the details and `tonight` is empty. All prices are before tax.
 */
export interface StayPrice {
  slug: string
  fromPaise: number
  tonight: TonightOffer | null
  dated: DatedPrice | null
}

export type UnavailableReason = 'sold_out' | 'min_nights' | 'too_many_guests'

export interface RoomPrice extends Omit<StayPrice, 'slug'> {
  listingId: string
  /** Why this room cannot be had on the chosen dates. */
  unavailable: { reason: UnavailableReason; minNights: number } | null
}
