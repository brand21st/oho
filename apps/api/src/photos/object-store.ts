import type { Clock } from '../common/clock.js'
import type { PhotoStoreConfig } from '../common/config.js'
import { LocalStore } from './local-store.js'

export const OBJECT_STORE = Symbol('OBJECT_STORE')

/** Photos in storage have paths like `/media/photos/…`. Others are part of the website itself. */
export const pathOf = (key: string) => `/media/${key}`
export const keyFromPath = (path: string | null) =>
  path?.startsWith('/media/') ? path.slice('/media/'.length) : null

/** Where photo files are kept. Keys starting with `photos/` are public, `uploads/` are private. */
export interface ObjectStore {
  /** A link that accepts one file of this type, for 10 minutes. */
  signUpload(
    key: string,
    contentType: string,
  ): Promise<{ url: string; headers: Record<string, string> }>
  exists(key: string): Promise<boolean>
  /** Null when there is no such file. */
  read(key: string, maxBytes: number): Promise<Buffer | null>
  publish(key: string, body: Buffer, contentType: string): Promise<void>
  /** Files that are already gone are fine. */
  remove(keys: string[]): Promise<void>
}

export function createObjectStore(config: PhotoStoreConfig, clock: Clock): ObjectStore {
  if (config.kind === 'local') return new LocalStore(config, clock)
  throw new Error('PHOTO_STORE=supabase is not ready yet')
}
