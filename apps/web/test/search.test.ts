import { expect, test } from 'vitest'
import { EMPTY_SEARCH, filterCount, parseSearch, searchQuery } from '../lib/search'
import { highlightsText, placeText, roomSleepsText } from '../lib/stay-text'

test('reads a full address and writes the same one', () => {
  const search = parseSearch({
    where: ' Fort Kochi ',
    guests: '4',
    kind: ['resort', 'hotel'],
    city: ['Goa', 'Goa', ''],
    amenity: 'garden',
    offer: '1',
    min: '1500',
    sort: 'price_low',
    page: '2',
  })
  expect(search).toEqual({
    ...EMPTY_SEARCH,
    where: 'Fort Kochi',
    guests: 4,
    kind: ['hotel', 'resort'],
    city: ['Goa'],
    amenity: ['garden'],
    offer: true,
    min: 1500,
    sort: 'price_low',
    page: 2,
  })
  expect(searchQuery(search)).toBe(
    '?where=Fort+Kochi&guests=4&kind=hotel&kind=resort&city=Goa&amenity=garden&offer=1&min=1500&sort=price_low&page=2',
  )
  expect(filterCount(search)).toBe(6)
})

test('ignores anything unusable', () => {
  for (const guests of ['0', '31', 'abc', '1.5', '-2']) {
    expect(
      parseSearch({ guests, kind: 'castle', amenity: 'tv', offer: 'yes', sort: 'name', page: '0' }),
    ).toEqual(EMPTY_SEARCH)
  }
  expect(parseSearch({ min: '5000', max: '2000' })).toEqual(EMPTY_SEARCH)
  expect(parseSearch({ where: ['Goa', 'Coorg'] }).where).toBe('Goa')
  expect(parseSearch({ where: 'x'.repeat(200) }).where).toHaveLength(60)
  expect(parseSearch({ where: '\0goa' }).where).toBe('goa')
  expect(searchQuery(EMPTY_SEARCH)).toBe('')
})

test('place and room text reads naturally', () => {
  const stay = { kind: 'resort', city: 'Coorg', state: 'Karnataka' } as const
  expect(placeText(stay)).toBe('Resort in Coorg, Karnataka')
  expect(placeText({ ...stay, city: 'Goa', state: 'Goa' })).toBe('Resort in Goa')
  const sleeps = (maxChildren: number) =>
    roomSleepsText({ maxAdults: 3, maxChildren } as Parameters<typeof roomSleepsText>[0])
  expect([0, 1, 2].map(sleeps)).toEqual([
    'Up to 3 adults',
    'Up to 3 adults and 1 child',
    'Up to 3 adults and 2 children',
  ])
})

test('highlights name the most telling amenities first', () => {
  expect(highlightsText({ amenities: ['wifi', 'parking', 'breakfast', 'pool', 'sea_view'] })).toBe(
    'Sea view, Swimming pool, Breakfast',
  )
  expect(highlightsText({ amenities: [] })).toBe('')
})
