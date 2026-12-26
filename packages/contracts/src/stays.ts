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

/** Whether a page address can belong to a stay. "prices" is an address of its own in the API. */
export const isStaySlug = (slug: string) => /^[a-z0-9-]{1,80}$/.test(slug) && slug !== 'prices'

export interface StayPhoto {
  path: string
  alt: string
  width: number
  height: number
}

export interface StayCard {
  slug: string
  name: string
  kind: PropertyKind
  city: string
  state: string
  maxGuests: number
  photos: StayPhoto[]
  isDemo: boolean
}

export interface StayRoom {
  listingId: string
  name: string
  description: string
  wholeProperty: boolean
  maxAdults: number
  maxChildren: number
}

export interface StayDetail extends StayCard {
  description: string
  amenities: AmenityKey[]
  checkInTime: string
  checkOutTime: string
  rooms: StayRoom[]
}

/** Lowest nightly price in the next 60 days, before tax. */
export interface StayPrice {
  slug: string
  fromPaise: number
}

export interface RoomPrice {
  listingId: string
  fromPaise: number
}
