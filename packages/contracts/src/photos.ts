import { z } from 'zod'

// The photos owners add, and what the API accepts for them.

export const MAX_PHOTOS = 100
export const MAX_SPACES = 30
export const MAX_MAIN_PHOTOS = 5
export const MAX_PHOTO_BYTES = 15_000_000
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const

/** Names an owner can pick for a space. Typing another one is always possible. */
export const SPACE_IDEAS: readonly string[] = [
  'Bedroom',
  'Bathroom',
  'Living room',
  'Kitchen',
  'Dining area',
  'Balcony',
  'Veranda',
  'Garden',
  'Pool',
  'Reception',
  'Restaurant',
  'View',
  'Outside',
  'Parking',
]

export type PhotoStatus = 'uploading' | 'processing' | 'ready' | 'failed'
export type PhotoFailure = 'unreadable' | 'too_large'

export interface OwnerPhoto {
  id: string
  spaceId: string | null
  status: PhotoStatus
  /** Null for a failed photo when the fault was ours, so the same file can work next time. */
  failure: PhotoFailure | null
  path: string | null
  width: number | null
  height: number | null
  description: string
}
export interface OwnerSpace {
  id: string
  name: string
  details: string
}
export interface PhotoBoard {
  spaces: OwnerSpace[]
  /** Space by space, and the unsorted ones last. */
  photos: OwnerPhoto[]
  /** Ids of the photos guests see first. */
  main: string[]
  /** Changes when the order or the list of photos or spaces does. */
  version: string
}
export interface UploadTicket {
  photoId: string
  /** Send the file here with PUT and these headers. */
  url: string
  headers: Record<string, string>
}

const id = z.guid().toLowerCase()
const spaceName = z.string().trim().min(1).max(60)
const spaceDetails = z.string().trim().max(200)

/** The browser makes the id, so asking again after a lost answer never makes a second photo. */
export const uploadSchema = z.strictObject({
  id,
  spaceId: id.nullable(),
  contentType: z.enum(PHOTO_TYPES, 'Please upload a JPG, PNG or WebP photo'),
  bytes: z.int().min(1, 'This file is empty').max(MAX_PHOTO_BYTES, 'Photos can be up to 15 MB'),
})
export type Upload = z.infer<typeof uploadSchema>

export const describePhotoSchema = z.strictObject({ description: z.string().trim().max(200) })

export const createSpaceSchema = z.strictObject({ name: spaceName, details: spaceDetails })
export type CreateSpace = z.infer<typeof createSpaceSchema>
export const updateSpaceSchema = createSpaceSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to change' })
export type UpdateSpace = z.infer<typeof updateSpaceSchema>

const photoIds = z.array(id).max(MAX_PHOTOS)
/** The whole order at once. Every photo and space of the property must be in it exactly once. */
export const arrangementSchema = z.strictObject({
  version: z.string().max(100),
  main: z.array(id).max(MAX_MAIN_PHOTOS, 'Choose up to 5 main photos'),
  spaces: z.array(z.strictObject({ id, photos: photoIds })).max(MAX_SPACES),
  unsorted: photoIds,
})
export type Arrangement = z.infer<typeof arrangementSchema>
