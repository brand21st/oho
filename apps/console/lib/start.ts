import type { Me } from '@easybook/contracts/console'

/** Where someone lands: setup while it is unfinished, else the hotel they used last. */
export function startPath({ businesses }: Me, last: string | null): string | null {
  if (businesses.length === 0 || businesses.some((business) => business.nextStep)) return '/setup'
  const ids = businesses.flatMap((business) => business.properties.map((property) => property.id))
  if (last && ids.includes(last)) return `/app/${last}`
  return ids.length === 1 ? `/app/${ids[0]}` : null
}
