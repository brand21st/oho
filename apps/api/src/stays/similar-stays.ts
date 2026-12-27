import type { SearchRow } from './stays.service.js'

export const SIMILAR_STAYS = 8
export type Place = Pick<SearchRow, 'slug' | 'kind' | 'city' | 'state' | 'amenities'>

/**
 * Stays in the same town, then of the same type in the same state, then anywhere else. Within each, those
 * that share the most amenities come first, and stays that tie keep the mixed order they came in.
 */
export function rankSimilar<T extends Place>(viewed: Place, others: T[]): T[] {
  return others
    .filter((stay) => stay.slug !== viewed.slug)
    .map((stay) => {
      const sameState = stay.state === viewed.state
      return {
        stay,
        nearness:
          sameState && stay.city === viewed.city ? 2 : +(sameState && stay.kind === viewed.kind),
        shared: stay.amenities.filter((amenity) => viewed.amenities.includes(amenity)).length,
      }
    })
    .filter(({ nearness, shared }) => nearness + shared > 0)
    .sort((a, b) => b.nearness - a.nearness || b.shared - a.shared)
    .map(({ stay }) => stay)
}
