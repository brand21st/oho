import { MAX_SEARCH_GUESTS, PROPERTY_KINDS, type PropertyKind } from '@easybook/contracts'

export interface Search {
  where: string
  guests: number | null
  kind: PropertyKind | null
}

/** Reads the page address. Anything unusable is ignored, so an edited link never breaks the page. */
export function parseSearch(params: Record<string, string | string[] | undefined>): Search {
  const one = (name: string) => {
    const value = params[name]
    return (Array.isArray(value) ? value[0] : value)?.replaceAll('\0', '').trim() ?? ''
  }
  const guests = /^\d{1,3}$/.test(one('guests')) ? Number(one('guests')) : 0
  return {
    where: one('where').slice(0, 60),
    guests: guests >= 1 && guests <= MAX_SEARCH_GUESTS ? guests : null,
    kind: PROPERTY_KINDS.find((kind) => kind === one('kind')) ?? null,
  }
}

/** `?where=…&guests=…&kind=…` with empty values left out, or an empty string. */
export function searchQuery({ where, guests, kind }: Search): string {
  const query = new URLSearchParams()
  if (where) query.set('where', where)
  if (guests) query.set('guests', String(guests))
  if (kind) query.set('kind', kind)
  return query.size > 0 ? `?${query}` : ''
}
