import type { StayCard } from '@easybook/contracts'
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

test('listing answers contain no price, tenant or owner', async () => {
  const cards = await list()
  const { body: detail } = await app.get('/api/public/stays/the-blue-house-wayanad')
  for (const key of [...keysIn(cards), ...keysIn(detail)])
    expect(key).not.toMatch(/paise|tenant|owner/i)
  expect(JSON.stringify([cards, detail])).not.toContain('Kabani Stays')
  expect(cards[0]).toMatchObject({ isDemo: true, photos: expect.any(Array) })
})

test('prices match the listed stays and are never cached by browsers', async () => {
  const { body, headers } = await app.get('/api/public/stays/prices?where=wayanad')
  expect(headers['cache-control']).toBe('no-store')
  expect(body).toHaveLength(2)
  expect(body).toContainEqual({
    slug: 'the-blue-house-wayanad',
    fromPaise: 150_000,
    tonight: null,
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
