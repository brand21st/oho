import type { StayCard, StayRoom } from '@easybook/contracts'
import { fill, text } from './text'

/** "Resort in Coorg, Karnataka", or "Resort in Goa" where the place and state share a name. */
export function placeText({ kind, city, state }: StayCard): string {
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
