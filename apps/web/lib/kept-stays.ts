import type { StayCard } from '@easybook/contracts'
import { useSyncExternalStore } from 'react'

/** What a small card needs. Kept whole, so saved stays show without asking the API for each one. */
export type TileStay = Pick<StayCard, 'slug' | 'name' | 'kind' | 'city' | 'state' | 'photos'> &
  Partial<Pick<StayCard, 'hasOffer' | 'trending'>>

type List = 'saved' | 'recent'
const MOST: Record<List, number> = { saved: 100, recent: 12 }
const CHANGED = 'easybook:stays'
const NONE: TileStay[] = []
const key = (list: List) => `easybook.${list}`
const cache = new Map<List, { raw: string | null; stays: TileStay[] }>()

/** Only this browser knows these lists. Anything unreadable counts as empty. */
function read(list: List): TileStay[] {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(key(list))
  } catch {} // storage can be switched off
  const known = cache.get(list)
  if (known?.raw === raw) return known.stays
  let stays = NONE
  try {
    const value: unknown = JSON.parse(raw ?? '[]')
    if (Array.isArray(value)) {
      stays = value.filter((stay) => typeof stay?.slug === 'string' && Array.isArray(stay.photos))
    }
  } catch {}
  cache.set(list, { raw, stays })
  return stays
}

function write(list: List, stays: TileStay[]) {
  try {
    localStorage.setItem(key(list), JSON.stringify(stays.slice(0, MOST[list])))
  } catch {}
  dispatchEvent(new Event(CHANGED))
}

const without = (list: List, slug: string) => read(list).filter((stay) => stay.slug !== slug)

/** Puts a stay at the front of a list. */
export function keepStay(list: List, stay: TileStay) {
  const { slug, name, kind, city, state, photos } = stay
  write(list, [
    { slug, name, kind, city, state, photos: photos.slice(0, 1) },
    ...without(list, slug),
  ])
}
export const dropStay = (list: List, slug: string) => write(list, without(list, slug))

function subscribe(changed: () => void) {
  addEventListener(CHANGED, changed)
  addEventListener('storage', changed) // another tab
  return () => {
    removeEventListener(CHANGED, changed)
    removeEventListener('storage', changed)
  }
}

/** Empty on the server and during the first render. */
export const useKeptStays = (list: List) =>
  useSyncExternalStore(
    subscribe,
    () => read(list),
    () => NONE,
  )
