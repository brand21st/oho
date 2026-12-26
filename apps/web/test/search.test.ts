import { expect, test } from 'vitest'
import { addMonths, nextWeekend, stayText } from '../lib/dates'
import { EMPTY_SEARCH, filterCount, parseSearch, searchQuery } from '../lib/search'
import { placeText, roomSleepsText } from '../lib/stay-text'

const TODAY = '2026-12-26'
const parse = (params: Parameters<typeof parseSearch>[0]) => parseSearch(params, TODAY)

test('reads a full address and writes the same one', () => {
  const search = parse({
    where: ' Fort Kochi ',
    guests: '4',
    checkIn: '2027-01-11',
    checkOut: '2027-01-13',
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
    checkIn: '2027-01-11',
    checkOut: '2027-01-13',
    kind: ['hotel', 'resort'],
    city: ['Goa'],
    amenity: ['garden'],
    offer: true,
    min: 1500,
    sort: 'price_low',
    page: 2,
  })
  expect(searchQuery(search)).toBe(
    '?where=Fort+Kochi&guests=4&checkIn=2027-01-11&checkOut=2027-01-13&kind=hotel&kind=resort&city=Goa&amenity=garden&offer=1&min=1500&sort=price_low&page=2',
  )
  expect(filterCount(search)).toBe(6)
})

test('ignores anything unusable', () => {
  for (const guests of ['0', '31', 'abc', '1.5', '-2']) {
    expect(
      parse({ guests, kind: 'castle', amenity: 'tv', offer: 'yes', sort: 'name', page: '0' }),
    ).toEqual(EMPTY_SEARCH)
  }
  expect(parse({ min: '5000', max: '2000' })).toEqual(EMPTY_SEARCH)
  expect(parse({ where: ['Goa', 'Coorg'] }).where).toBe('Goa')
  expect(parse({ where: 'x'.repeat(200) }).where).toHaveLength(60)
  expect(parse({ where: '\0goa' }).where).toBe('goa')
  expect(searchQuery(EMPTY_SEARCH)).toBe('')
})

test('dates that cannot be booked are dropped, so old links still work', () => {
  for (const [checkIn, checkOut] of [
    ['2026-12-25', '2026-12-27'], // begins in the past
    ['2027-01-11', '2027-01-11'],
    ['2027-01-13', '2027-01-11'],
    ['2027-02-30', '2027-03-02'],
    ['2027-01-11', '2027-06-11'],
    ['2027-01-11', ''],
  ])
    expect(parse({ checkIn, checkOut })).toEqual(EMPTY_SEARCH)
  const tonight = parse({ checkIn: TODAY, checkOut: '2026-12-27' })
  expect(tonight).toMatchObject({ checkIn: TODAY, checkOut: '2026-12-27', guests: 2 })
  expect(filterCount(tonight)).toBe(0)
})

test('dates read naturally', () => {
  const say = (checkIn: string, checkOut: string) => stayText({ checkIn, checkOut }, TODAY)
  expect(say('2027-01-11', '2027-01-13')).toBe('11 – 13 Jan')
  expect(say('2026-12-30', '2027-01-02')).toBe('30 Dec – 2 Jan')
  expect(say('2028-01-11', '2028-01-13')).toBe('11 – 13 Jan 2028')
  expect(addMonths('2027-01-31', 1)).toBe('2027-02-28')
  expect(addMonths('2027-01-15', -2)).toBe('2026-11-15')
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

test('the weekend is the coming Friday to Sunday', () => {
  expect(nextWeekend('2026-12-24')).toEqual({ checkIn: '2026-12-25', checkOut: '2026-12-27' })
  expect(nextWeekend('2026-12-25').checkIn).toBe('2026-12-25') // a Friday
  expect(nextWeekend('2026-12-26').checkIn).toBe('2027-01-01')
  expect(nextWeekend('2026-12-27').checkIn).toBe('2027-01-01')
})
