import { expect, test } from 'vitest'
import { townGuide } from '../lib/town-guide'

const TOWNS = [
  ...['Wayanad', 'Munnar', 'Fort Kochi', 'Varkala', 'Alappuzha'].map((city) => [city, 'Kerala']),
  ['Coorg', 'Karnataka'],
  ['Puducherry', 'Puducherry'],
  ['Goa', 'Goa'],
  ['Udaipur', 'Rajasthan'],
  ['Jaipur', 'Rajasthan'],
  ['Rishikesh', 'Uttarakhand'],
  ['Manali', 'Himachal Pradesh'],
] as [string, string][]

test.each(TOWNS)('%s, %s has five places', (city, state) => {
  const places = townGuide(city, state)
  expect(new Set(places.map((place) => place.name)).size).toBe(5)
  for (const { name, about } of places) {
    expect(about.length, name).toBeGreaterThan(10)
    expect(about.length, name).toBeLessThanOrEqual(70)
    // Distances, fees and opening hours go out of date.
    expect(about, name).not.toMatch(/₹|\bkm\b|\d\s?(am|pm)\b|minutes/i)
  }
})

test('a town without a guide has no places', () => {
  expect(townGuide('Nowhere', 'Kerala')).toEqual([])
  expect(townGuide('Jaipur', 'Kerala')).toEqual([])
})

test('a place opens as a search on Google Maps', () => {
  const link = new URL(townGuide('Wayanad', 'Kerala')[0]?.href ?? '')
  expect(link.origin + link.pathname).toBe('https://www.google.com/maps/search/')
  expect(Object.fromEntries(link.searchParams)).toEqual({
    api: '1',
    query: 'Edakkal Caves, Wayanad, Kerala',
  })
  // Goa is a town and a state here, and is not named twice.
  expect(new URL(townGuide('Goa', 'Goa')[0]?.href ?? '').searchParams.get('query')).toBe(
    'Palolem Beach, Goa',
  )
})
