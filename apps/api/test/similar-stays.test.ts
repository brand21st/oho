import { expect, test } from 'vitest'
import { type Place, rankSimilar } from '../src/stays/similar-stays.js'

const place = (slug: string, change: Partial<Place> = {}): Place => ({
  slug,
  kind: 'resort',
  city: 'Coorg',
  state: 'Karnataka',
  amenities: ['wifi'],
  ...change,
})
const viewed = place('viewed', {
  kind: 'homestay',
  city: 'Wayanad',
  state: 'Kerala',
  amenities: ['garden', 'kitchen', 'wifi'],
})
const order = (...others: Place[]) => rankSimilar(viewed, others).map((stay) => stay.slug)

test('the same town comes first, then the same type in the state, then shared amenities', () => {
  const elsewhere = place('elsewhere', { amenities: ['garden', 'kitchen', 'wifi'] })
  const sameState = place('state', { kind: 'homestay', city: 'Munnar', state: 'Kerala' })
  const sameTown = place('town', { city: 'Wayanad', state: 'Kerala', amenities: [] })
  expect(order(elsewhere, sameState, sameTown)).toEqual(['town', 'state', 'elsewhere'])
})

test('within a group most shared amenities win, and ties keep their order', () => {
  const town = { city: 'Wayanad', state: 'Kerala' }
  expect(
    order(
      place('one', { ...town, amenities: ['wifi', 'pool'] }),
      place('also one', { ...town, amenities: ['garden'] }),
      place('two', { ...town, amenities: ['wifi', 'garden'] }),
    ),
  ).toEqual(['two', 'one', 'also one'])
})

test('leaves out the stay itself and stays with nothing in common', () => {
  expect(order(viewed, place('nothing', { amenities: ['pool'] }), place('wifi'))).toEqual(['wifi'])
})

test('a town of the same name in another state is another town', () => {
  const namesake = place('namesake', { city: 'Wayanad', state: 'Goa' })
  const sharesMore = place('more', { amenities: ['wifi', 'garden'] })
  expect(order(namesake, sharesMore)).toEqual(['more', 'namesake'])
})
