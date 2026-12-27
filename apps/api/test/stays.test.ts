import type { StayCard, StayResults } from '@easybook/contracts'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { startTestApp, type TestApp } from './helpers.js'

let app: TestApp
beforeAll(async () => {
  app = await startTestApp()
})
afterAll(() => app?.close())

const list = async (query = ''): Promise<StayCard[]> => {
  const { status, body } = await app.get(`/api/public/stays${query}`)
  expect(status).toBe(200)
  return body
}

/** Every key at any depth. */
const keysIn = (value: unknown): string[] =>
  value && typeof value === 'object'
    ? Object.entries(value).flatMap(([key, inner]) => [key, ...keysIn(inner)])
    : []

test('health', async () => {
  expect((await app.get('/api/health')).body).toEqual({ ok: true, database: true, redis: true })
})

test('lists stays and filters by place, guests and kind', async () => {
  expect(await list()).toHaveLength(24)
  const wayanad = await list('?where=%20%20way%20')
  expect(wayanad.map((s) => s.city)).toEqual(['Wayanad', 'Wayanad'])
  expect(await list('?where=WAYANAD')).toHaveLength(2)
  expect(await list('?where=%25')).toHaveLength(0)
  expect(await list('?where=_')).toHaveLength(0)
  expect((await list('?kind=homestay')).every((s) => s.kind === 'homestay')).toBe(true)
  expect(await list('?where=wayanad&kind=resort')).toHaveLength(1)
  expect(await list('?category=pool')).toHaveLength(7)
  expect((await app.get('/api/public/stays/prices?category=pool')).body).toHaveLength(7)
})

test('guests hides places whose largest listing is too small', async () => {
  const large = await list('?guests=5')
  expect(large.length).toBeGreaterThan(0)
  expect(large.length).toBeLessThan(24)
  expect(large.every((s) => s.maxGuests >= 5)).toBe(true)
})

test.each([
  'guests=0',
  'guests=abc',
  'guests=1.5',
  'guests=31',
  'kind=castle',
  'category=wifi',
  'where=a&where=b',
  'where=%00',
])('refuses %s', async (query) => {
  const { status, body } = await app.get(`/api/public/stays?${query}`)
  expect(status).toBe(422)
  expect(body.error.code).toBe('VALIDATION_FAILED')
})

const find = async (query = ''): Promise<StayResults> => {
  const { status, body } = await app.get(`/api/public/stays/search${query}`)
  expect(status, query).toBe(200)
  return body
}

test('results are filtered by every group and shown a page at a time', async () => {
  const all = await find()
  expect([all.total, all.stays.length]).toEqual([24, 20])
  expect((await find('?page=2')).stays).toHaveLength(24)
  expect((await find('?kind=hotel&kind=resort')).total).toBe(16)
  expect((await find('?city=Goa&city=Munnar')).total).toBe(4)
  const both = await find('?amenity=pool&amenity=wifi&page=2')
  expect(both.total).toBeGreaterThan(0)
  expect(
    both.stays.every((s) => s.amenities.includes('pool') && s.amenities.includes('wifi')),
  ).toBe(true)
  expect((await find('?offer=1')).stays.every((s) => s.hasOffer)).toBe(true)
  expect((await find('?trending=1')).total).toBe(4)
  expect((await find('?where=wayanad&kind=resort')).total).toBe(1)
})

test('each count is what choosing that option would show', async () => {
  const { counts } = await find('?kind=hotel&amenity=wifi')
  // Another type adds to the list; another amenity narrows it.
  expect(counts.kind.resort).toBe((await find('?kind=resort&amenity=wifi')).total)
  for (const amenity of ['pool', 'breakfast'] as const) {
    const { total } = await find(`?kind=hotel&amenity=wifi&amenity=${amenity}`)
    expect(counts.amenity[amenity] ?? 0, amenity).toBe(total)
  }
  for (const city of ['Goa', 'Jaipur'])
    expect(counts.city[city] ?? 0).toBe((await find(`?kind=hotel&amenity=wifi&city=${city}`)).total)
  expect(counts.offer).toBe((await find('?kind=hotel&amenity=wifi&offer=1')).total)
  expect(Object.keys((await find('?city=Goa')).counts.city)).toHaveLength(12)
})

test('price filters and sorting use the price a card shows', async () => {
  const { body } = await app.get('/api/public/stays/prices')
  const shown = new Map<string, number>(
    body.map((p: { slug: string; fromPaise: number; tonight: { paise: number } | null }) => [
      p.slug,
      p.tonight?.paise ?? p.fromPaise,
    ]),
  )
  const priced = async (query: string) =>
    (await find(query)).stays.map((stay) => shown.get(stay.slug) ?? 0)
  const low = await priced('?sort=price_low&page=2')
  expect(low).toEqual([...shown.values()].sort((a, b) => a - b))
  expect(await priced('?sort=price_high&page=2')).toEqual(low.toReversed())
  const range = await priced('?min=2200&max=3400&page=2')
  expect(range).toHaveLength(low.filter((p) => p >= 220_000 && p <= 340_000).length)
  expect(Math.min(...range)).toBe(220_000)
  expect((await find('?sort=popular')).stays[0]?.slug).toBe('jal-bagh')
})

test.each(['kind=castle', 'amenity=tv', 'min=-1', 'max=1.5', 'sort=name', 'page=0', 'offer=yes'])(
  'the results refuse %s',
  async (query) => {
    expect((await app.get(`/api/public/stays/search?${query}`)).status).toBe(422)
  },
)

test('listing answers contain no price, tenant or owner', async () => {
  const cards = await list()
  const { body: detail } = await app.get('/api/public/stays/the-blue-house-wayanad')
  for (const key of [...keysIn(cards), ...keysIn(detail), ...keysIn(await find())])
    expect(key).not.toMatch(/paise|tenant|owner/i)
  expect(JSON.stringify([cards, detail])).not.toContain('Kabani Stays')
  expect(cards[0]).toMatchObject({ isDemo: true, photos: expect.any(Array) })
})

test('a stay has all its photos by space, and a card only the first few', async () => {
  const { body } = await app.get('/api/public/stays/the-blue-house-wayanad')
  expect(body.photos).toHaveLength(10)
  expect(body.spaces[0]).toEqual({
    name: 'Bedrooms',
    details: expect.any(String),
    photos: [1, 3, 5],
  })
  for (const card of await list()) expect(card.photos).toHaveLength(5)
})

test('prices match the listed stays and are never cached by browsers', async () => {
  const { body, headers } = await app.get('/api/public/stays/prices?where=wayanad')
  expect(headers['cache-control']).toBe('no-store')
  expect(body).toHaveLength(2)
  expect(body).toContainEqual({
    slug: 'the-blue-house-wayanad',
    fromPaise: 150_000,
    tonight: null,
    dated: null,
  })
})

test('detail and room prices', async () => {
  const { body } = await app.get('/api/public/stays/the-blue-house-wayanad')
  expect(body).toMatchObject({ city: 'Wayanad', checkInTime: '14:00', maxGuests: 7 })
  expect(body.rooms.map((r: { name: string }) => r.name)).toEqual([
    'Back Room',
    'Garden Room',
    'Whole house',
  ])
  expect(body.rooms[2].wholeProperty).toBe(true)
  const prices = await app.get('/api/public/stays/the-blue-house-wayanad/prices')
  expect(prices.headers['cache-control']).toBe('no-store')
  expect(prices.body.map((p: { fromPaise: number }) => p.fromPaise)).toEqual([
    150_000, 180_000, 300_000,
  ])
})

test('tonight prices match the stays marked as offers', async () => {
  const cards = await list()
  const { body } = await app.get('/api/public/stays/prices')
  const offers = body.filter((p: { tonight: unknown }) => p.tonight)
  expect(offers).toHaveLength(6)
  for (const { slug, tonight } of offers) {
    expect(cards.find((card) => card.slug === slug)?.hasOffer).toBe(true)
    expect(tonight.paise).toBeLessThanOrEqual(tonight.usualPaise * 0.95)
  }
  expect(cards.filter((card) => card.hasOffer)).toHaveLength(6)
  expect(cards.filter((card) => card.trending)).toHaveLength(4)
  const rooms = await app.get(`/api/public/stays/${offers[0].slug}/prices`)
  expect(rooms.body.filter((r: { tonight: unknown }) => r.tonight)).toHaveLength(1)
})

const DATES = 'checkIn=2027-01-11&checkOut=2027-01-13' // Monday to Wednesday, a week ahead

test('with dates only stays with a free room are listed, at the price of those nights', async () => {
  const free = await find(`?${DATES}&page=2`)
  const slugs = free.stays.map((stay) => stay.slug)
  expect(free.total).toBe(18)
  for (const full of ['palm-grove-house', 'jal-bagh', 'hotel-ochre', 'kabani-hill-resort'])
    expect(slugs).not.toContain(full)
  expect(slugs).toContain('stillwater-cottages') // only its cheapest room is taken

  const { body } = await app.get(`/api/public/stays/prices?${DATES}`)
  expect(body.map((p: { slug: string }) => p.slug).sort()).toEqual(slugs.toSorted())
  const blue = body.find((p: { slug: string }) => p.slug === 'the-blue-house-wayanad')
  expect(blue).toMatchObject({ fromPaise: 150_000, tonight: null })
  expect(blue.dated).toEqual({
    nights: 2,
    totalPaise: 300_000,
    perNightPaise: 150_000,
    usualPerNightPaise: null,
  })
  const offers = body.filter(
    (p: { dated: { usualPerNightPaise: number } }) => p.dated.usualPerNightPaise,
  )
  expect(offers.map((p: { slug: string }) => p.slug).sort()).toEqual(
    (await find(`?${DATES}&offer=1`)).stays.map((stay) => stay.slug).sort(),
  )
  const low = await find(`?${DATES}&sort=price_low&max=2000`)
  expect(low.stays.length).toBeGreaterThan(0)
})

test('a room sold a moment ago is gone from the next search', async () => {
  const query = `?where=blue%20house&${DATES}`
  expect((await find(query)).total).toBe(1)
  await app.db.owner.execute(sql`with block as (
      insert into unit_blocks (tenant_id, property_id, unit_id, starts_on, ends_on, reason)
      select u.tenant_id, u.property_id, u.id, date '2027-01-12', date '2027-01-13', 'sold'
      from units u join properties p on p.id = u.property_id
      where p.slug = 'the-blue-house-wayanad' returning *)
    insert into unit_nights (tenant_id, property_id, unit_id, night, block_id)
    select tenant_id, property_id, unit_id, starts_on, id from block`)
  try {
    expect((await find(query)).total).toBe(0)
    // Check-out on the day the next guest arrives is fine.
    expect((await find('?where=blue%20house&checkIn=2027-01-10&checkOut=2027-01-12')).total).toBe(1)
    const { body } = await app.get(`/api/public/stays/the-blue-house-wayanad/prices?${DATES}`)
    expect(body.map((r: { unavailable: { reason: string } }) => r.unavailable.reason)).toEqual([
      'sold_out',
      'sold_out',
      'sold_out',
    ])
  } finally {
    await app.db.owner.execute(sql`delete from unit_blocks where reason = 'sold'`)
  }
})

test('rooms say why they cannot be had', async () => {
  const path = '/api/public/stays/the-blue-house-wayanad/prices'
  const { body, headers } = await app.get(`${path}?${DATES}&guests=6`)
  expect(headers['cache-control']).toBe('no-store')
  const reasons = body.map((r: { unavailable: { reason: string } | null }) => r.unavailable?.reason)
  expect(reasons.filter((reason: string) => reason === 'too_many_guests')).toHaveLength(2)
  expect(reasons).toContain(undefined) // the whole house has the space
  expect((await app.get(`/api/public/stays/nowhere/prices?${DATES}`)).status).toBe(404)
})

test.each([
  'checkIn=2027-01-11',
  'checkOut=2027-01-11',
  'checkIn=2027-01-03&checkOut=2027-01-05',
  'checkIn=2027-01-11&checkOut=2027-01-11',
  'checkIn=2027-02-30&checkOut=2027-03-02',
  'checkIn=2027-01-11&checkOut=2027-06-11',
])('refuses the dates %s', async (query) => {
  for (const path of [
    'search',
    'prices',
    'the-blue-house-wayanad/prices',
    'the-blue-house-wayanad/similar',
  ]) {
    const { status, body } = await app.get(`/api/public/stays/${path}?${query}`)
    expect(status, path).toBe(422)
    expect(body.error.code).toBe('INVALID_STAY')
  }
})

const similar = async (slug: string, query = ''): Promise<StayCard[]> => {
  const { status, body } = await app.get(`/api/public/stays/${slug}/similar${query}`)
  expect(status, slug + query).toBe(200)
  return body
}

test('similar stays start with the same town and never include the stay itself', async () => {
  const stays = await similar('the-blue-house-wayanad')
  expect(stays).toHaveLength(8)
  expect(stays[0]?.slug).toBe('kabani-hill-resort')
  expect(stays[1]).toMatchObject({ kind: 'homestay', state: 'Kerala' })
  expect(stays.map((stay) => stay.slug)).not.toContain('the-blue-house-wayanad')
  for (const key of keysIn(stays)) expect(key).not.toMatch(/paise|tenant|owner/i)
})

test('with dates and guests similar stays have a free room for them', async () => {
  const free = (await find(`?${DATES}&guests=4&page=2`)).stays.map((stay) => stay.slug)
  const stays = await similar('the-blue-house-wayanad', `?${DATES}&guests=4`)
  expect(stays.length).toBeGreaterThan(0)
  for (const { slug } of stays) expect(free).toContain(slug)
  expect(stays.map((stay) => stay.slug)).not.toContain('kabani-hill-resort') // full
  // The stay in view may itself be full, or too small.
  expect((await similar('kabani-hill-resort', `?${DATES}`))[0]?.slug).toBe('the-blue-house-wayanad')
  expect(await similar('the-blue-house-wayanad', '?guests=30')).toEqual([])
})

test('a real place never leads its guests to invented ones', async () => {
  const setDemo = (demo: boolean) =>
    app.db.owner.execute(
      sql`update properties set is_demo = ${demo} where slug = 'the-blue-house-wayanad'`,
    )
  await setDemo(false)
  try {
    expect(await similar('the-blue-house-wayanad')).toEqual([])
  } finally {
    await setDemo(true)
  }
})

test('similar stays of an unknown place are not found', async () => {
  for (const slug of ['nowhere', 'No%00where'])
    expect((await app.get(`/api/public/stays/${slug}/similar`)).status).toBe(404)
  expect((await app.get('/api/public/stays/jal-bagh/similar?guests=0')).status).toBe(422)
})

test('a visitor counts once a day for each stay', async () => {
  const visit = async (slug: string, agent: string) =>
    (
      await app.api.inject({
        method: 'POST',
        url: `/api/public/stays/${slug}/views`,
        headers: { 'user-agent': agent },
      })
    ).statusCode
  expect(await visit('ghat-road-hotel', 'one')).toBe(204)
  expect(await visit('ghat-road-hotel', 'one')).toBe(204)
  expect(await visit('ghat-road-hotel', 'two')).toBe(204)
  expect(await visit('nowhere', 'one')).toBe(204)
  const rows = await app.db.owner.execute(sql`select v.views, v.day::text from stay_views v
    join properties p on p.id = v.property_id where p.slug = 'ghat-road-hotel'`)
  expect([...rows]).toEqual([{ views: 2, day: '2027-01-04' }])
})

test('unknown and unpublished places are not found', async () => {
  await app.db.owner.execute(
    sql`update properties set status = 'suspended' where slug = 'blue-door-kochi'`,
  )
  for (const path of [
    'nowhere',
    'nowhere/prices',
    '%00',
    '%00/prices',
    'blue-door-kochi',
    'blue-door-kochi/prices',
  ]) {
    const { status, body } = await app.get(`/api/public/stays/${path}`)
    expect(status, path).toBe(404)
    expect(body.error.code).toBe('NOT_FOUND')
  }
  expect((await app.get('/api/nothing-here')).body.error.code).toBe('NOT_FOUND')
  await app.db.owner.execute(
    sql`update properties set status = 'published' where slug = 'blue-door-kochi'`,
  )
})

test('suspending a place hides it at once, even from saved results', async () => {
  const setStatus = (status: string) =>
    app.db.owner.execute(
      sql`update properties set status = ${status} where slug = 'the-blue-house-wayanad'`,
    )
  const query = '?where=blue%20house'
  expect(await list(query)).toHaveLength(1)
  await setStatus('suspended')
  try {
    expect(await list(query)).toEqual([])
    expect((await app.get(`/api/public/stays/prices${query}`)).body).toEqual([])
    const suggested = await similar('kabani-hill-resort')
    expect(suggested.map((stay) => stay.slug)).not.toContain('the-blue-house-wayanad')
    expect((await app.get('/api/public/stays/the-blue-house-wayanad/similar')).status).toBe(404)
  } finally {
    await setStatus('published')
  }
})

test('still answers when Redis is down', async () => {
  const offline = await startTestApp({ redisUrl: 'redis://127.0.0.1:1/5' })
  try {
    const started = performance.now()
    expect((await offline.get('/api/public/stays')).body).toHaveLength(24)
    expect(performance.now() - started).toBeLessThan(1500)
    expect((await offline.get('/api/health')).body).toEqual({
      ok: true,
      database: true,
      redis: false,
    })
  } finally {
    await offline.close()
  }
})
