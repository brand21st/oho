import guides from '@/messages/town-guides.json'

export interface GuidePlace {
  name: string
  about: string
  /** A search on Google Maps. */
  href: string
}

/** Places to visit in a town, or none if nobody has written its guide. Only for server components. */
export function townGuide(city: string, state: string): GuidePlace[] {
  const guide = guides.find((town) => town.city === city && town.state === state)
  const town = city === state ? city : `${city}, ${state}`
  return (guide?.places ?? []).map((place) => ({
    ...place,
    href: `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: `${place.name}, ${town}` })}`,
  }))
}
