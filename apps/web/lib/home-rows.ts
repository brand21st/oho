import { STAY_CATEGORIES, type StayCard } from '@easybook/contracts'
import type { FeedRow } from '@/components/home/home-feed'
import type { Place } from '@/components/home/home-header'
import type { InspirationTab } from '@/components/home/inspiration'
import { type StayDates, stayText } from './dates'
import { staysPath, USUAL_GUESTS } from './search'
import { serverText } from './server-text'
import { fill, text } from './text'

const ROW = 14 // cards in one row at most
const ENOUGH = 4 // stays a place or category needs for a row of its own

const countText = (count: number) =>
  fill(count === 1 ? text.places.one : text.places.other, { count })

/** Places with the most stays first. */
export function placesOf(stays: StayCard[]): Place[] {
  return [...Map.groupBy(stays, (stay) => stay.city)]
    .map(([city, found]) => ({ city, state: found[0]?.state ?? '', count: found.length }))
    .sort((a, b) => b.count - a.count || a.city.localeCompare(b.city))
}

/** The rows of the home page. Only rows with real stays in them are made. */
export function homeRows(input: {
  stays: StayCard[]
  weekend: StayCard[]
  dates: StayDates
  today: string
}): FeedRow[] {
  const { stays, weekend, dates, today } = input
  const big = (key: 'city' | 'state') =>
    [...Map.groupBy(stays, (stay) => stay[key])]
      .filter(([, found]) => found.length >= ENOUGH)
      .sort(([, a], [, b]) => b.length - a.length)
  // A state gets a row only if none of its cities has one already.
  const cities = big('city')
  const covered = new Set(cities.map(([, found]) => found[0]?.state))
  const areas = [...cities, ...big('state').filter(([state]) => !covered.has(state))]

  const rows: FeedRow[] = [
    {
      title: text.offers.title,
      note: text.offers.note,
      search: { offer: true },
      stays: stays.filter((stay) => stay.hasOffer),
    },
    {
      title: text.home.weekend,
      note: fill(text.home.weekendNote, { dates: stayText(dates, today), guests: USUAL_GUESTS }),
      search: { ...dates, guests: USUAL_GUESTS },
      stays: weekend,
    },
    {
      title: text.trending.title,
      note: text.trending.note,
      search: { trending: true },
      stays: stays.filter((stay) => stay.trending),
    },
    ...areas.map(([name, found]) => ({
      title: fill(text.home.area, { name }),
      search: { where: name },
      stays: found,
    })),
    ...STAY_CATEGORIES.map((category) => ({
      title: serverText.categoryRows[category],
      search: { amenity: [category] },
      stays: stays.filter((stay) => stay.amenities.includes(category)),
    })).filter((row) => row.stays.length >= ENOUGH),
  ]
  return rows
    .filter((row) => row.stays.length > 0)
    .map((row) => ({ ...row, stays: row.stays.slice(0, ROW) }))
}

export function inspirationTabs(stays: StayCard[]): InspirationTab[] {
  const all = {
    title: text.inspiration.popular,
    links: placesOf(stays).map(({ city, count }) => ({
      href: staysPath({ city: [city] }),
      name: city,
      note: countText(count),
    })),
  }
  const byCategory = STAY_CATEGORIES.map((category) => ({
    title: text.categories[category],
    links: placesOf(stays.filter((stay) => stay.amenities.includes(category))).map(
      ({ city, count }) => ({
        href: staysPath({ city: [city], amenity: [category] }),
        name: city,
        note: countText(count),
      }),
    ),
  }))
  return [all, ...byCategory].filter((tab) => tab.links.length > 0)
}
