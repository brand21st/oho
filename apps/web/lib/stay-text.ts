import { STAY_CATEGORIES, type StayRoom, type StaySummary } from '@easybook/contracts'
import { fill, text } from './text'

/** "Resort in Coorg, Karnataka", or "Resort in Goa" where the place and state share a name. */
export function placeText({
  kind,
  city,
  state,
}: Pick<StaySummary, 'kind' | 'city' | 'state'>): string {
  const message = city === state ? text.card.placeOnly : text.card.place
  return fill(message, { kind: text.kindOne[kind], city, state })
}

export function roomSleepsText({ maxAdults, maxChildren }: StayRoom): string {
  const message =
    maxChildren === 0
      ? text.stay.sleepsAdults
      : maxChildren === 1
        ? text.stay.sleepsOneChild
        : text.stay.sleeps
  return fill(message, { adults: maxAdults, children: maxChildren })
}

/** The three amenities people choose a stay for, most telling first: "Sea view, Pool, Breakfast". */
export function highlightsText({ amenities }: Pick<StaySummary, 'amenities'>): string {
  const telling: string[] = [...STAY_CATEGORIES, 'ayurveda', 'bonfire', 'kitchen', 'breakfast']
  const rank = (amenity: string) => telling.indexOf(amenity) + 1 || telling.length + 1
  return amenities
    .toSorted((a, b) => rank(a) - rank(b))
    .slice(0, 3)
    .map((amenity) => text.amenity[amenity])
    .join(', ')
}
