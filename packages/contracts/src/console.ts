import { z } from 'zod'
import { phoneSchema } from './phone.js'
import type { Role } from './roles.js'
import type { HousekeepingStatus, Rates } from './schemas.js'
import type { PropertyKind } from './stays.js'

// What the owner app sends and gets back.

const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) => !value.includes('\0'), 'Contains an unusable character')

/** An owner must have a phone, so the API asks for it when none is saved. */
export const updateMeSchema = z.strictObject({ name: text(120), phone: phoneSchema.optional() })
export type UpdateMe = z.output<typeof updateMeSchema>

/** What a new owner still has to fill in before the hotel can take bookings. */
export type SetupStep = 'contact' | 'property' | 'property_contact' | 'rooms' | 'prices'
export interface Business {
  id: string
  name: string
  role: Role
  nextStep: SetupStep | null
  /** Oldest first. `nextStep` is about the first one. */
  properties: { id: string; name: string; kind: PropertyKind }[]
}
export interface Me {
  email: string | null
  name: string | null
  phone: string | null
  businesses: Business[]
}

export const devSignInSchema = z.strictObject({ email: z.string().trim().pipe(z.email()) })

export const createRoomsSchema = z
  .strictObject({
    roomTypes: z
      .array(z.strictObject({ name: text(120), roomNames: z.array(text(60)).min(1).max(100) }))
      .min(1)
      .max(20),
    /** Also makes a room type of this name that books every room together. */
    wholeHome: text(120).optional(),
  })
  .refine(
    ({ roomTypes }) => {
      const names = roomTypes.flatMap((type) => type.roomNames)
      return new Set(names).size === names.length
    },
    { path: ['roomTypes'], message: 'Each room needs its own name' },
  )
export type CreateRooms = z.output<typeof createRoomsSchema>

/** `to` is not included. */
export const datePricesSchema = z.strictObject({ from: z.iso.date(), to: z.iso.date() }).refine(
  ({ from, to }) => {
    const nights = (Date.parse(to) - Date.parse(from)) / 86_400_000
    return nights > 0 && nights <= 92
  },
  { path: ['to'], message: 'Choose 1 to 92 nights' },
)

export interface HousekeepingRoom {
  id: string
  name: string
  status: HousekeepingStatus
  roomTypes: string[]
}

export interface OwnerUnit {
  id: string
  name: string
  housekeepingStatus: HousekeepingStatus
  active: boolean
}
export interface OwnerListing {
  id: string
  name: string
  description: string
  allocationMode: 'any' | 'all'
  active: boolean
  unitIds: string[]
  unitCount: number
  /** Null without a price. Missing for a role that may not see prices. */
  rates?: Rates | null
}
export interface OwnerProperty {
  id: string
  slug: string
  name: string
  kind: PropertyKind
  status: 'draft' | 'in_review' | 'changes_requested' | 'approved' | 'published' | 'suspended'
  description: string
  city: string
  state: string
  address: string | null
  pinCode: string | null
  phoneE164: string | null
  gstRegistered: boolean
  gstRatesReady: boolean
  checkInTime: string
  checkOutTime: string
  units: OwnerUnit[]
  listings: OwnerListing[]
}
