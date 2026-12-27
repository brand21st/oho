import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import { createTestDb, type TestDb } from '../src/testing/index.js'

let db: TestDb
const tenant = randomUUID()
const property = randomUUID()
const spaceA = randomUUID()
const spaceB = randomUUID()

beforeAll(async () => {
  db = await createTestDb()
  await db.owner.execute(sql`insert into tenants (id, name) values (${tenant}, 'T')`)
  await db.owner.execute(sql`insert into properties (id, tenant_id, slug, name, kind, status)
    values (${property}, ${tenant}, 'blue-house', 'The Blue House', 'homestay', 'published')`)
})
afterAll(() => db?.close())

beforeEach(async () => {
  await db.owner.execute(sql`delete from property_photos`)
  await db.owner.execute(sql`delete from photo_spaces`)
  await db.owner.execute(sql`insert into photo_spaces (id, tenant_id, property_id, name, position)
    values (${spaceA}, ${tenant}, ${property}, 'Garden', 0),
      (${spaceB}, ${tenant}, ${property}, 'Kitchen', 1)`)
  await add('a1', 0, spaceA)
  await add('a2', 1, spaceA)
  await add('b1', 2, spaceB)
  await add('u1', 3, null)
})

const add = (path: string, position: number, space: string | null) =>
  db.owner.execute(sql`insert into property_photos
    (tenant_id, property_id, path, alt, width, height, position, space_id)
    values (${tenant}, ${property}, ${path}, '', 3, 2, ${position}, ${space})`)

async function photos() {
  const [row] = await db.owner.execute<{ photos: { path: string; alt: string }[] }>(
    sql`select stay_photos(${property}) as photos`,
  )
  return row?.photos ?? []
}
const paths = async () => (await photos()).map((photo) => photo.path)
const spaces = async () => [
  ...(await db.app.execute<{ name: string; photos: number[] }>(
    sql`select name, photos from public_stay_spaces('blue-house')`,
  )),
]
/** The Postgres code of a refused change. Drizzle keeps it on the cause. */
const refusal = (work: Promise<unknown>) =>
  work.then(
    () => undefined,
    (error) => error.cause?.code,
  )

test('main photos come first, then one of each space in turn', async () => {
  expect(await paths()).toEqual(['a1', 'b1', 'u1', 'a2'])
  await db.owner.execute(sql`update property_photos set main_position = 0 where path = 'a2'`)
  expect(await paths()).toEqual(['a2', 'a1', 'b1', 'u1'])
  // The tour keeps the order the owner gave inside each space.
  expect(await spaces()).toEqual([
    { name: 'Garden', photos: [1, 0] },
    { name: 'Kitchen', photos: [2] },
  ])
})

test('photos not ready are invisible and shift no numbers', async () => {
  await db.owner.execute(sql`update property_photos
    set status = 'processing', path = null, width = null, height = null where path = 'b1'`)
  const shown = await paths()
  expect(shown).toEqual(['a1', 'u1', 'a2'])
  const [garden, ...others] = await spaces()
  expect(garden?.photos.map((place) => shown[place])).toEqual(['a1', 'a2'])
  expect(others).toEqual([])
})

test('a blank description is filled in', async () => {
  await db.owner.execute(sql`update property_photos set alt = 'Red gate' where path = 'a2'`)
  expect((await photos()).map((photo) => photo.alt)).toEqual([
    'Garden at The Blue House',
    'Kitchen at The Blue House',
    'The Blue House',
    'Red gate',
  ])
})

test('rows can swap places in one transaction', async () => {
  await db.owner.transaction(async (tx) => {
    await tx.execute(sql`set constraints all deferred`)
    await tx.execute(sql`update property_photos set position = 1 where path = 'a1'`)
    await tx.execute(sql`update property_photos set position = 0 where path = 'a2'`)
    await tx.execute(sql`update photo_spaces set position = 1 where id = ${spaceA}`)
    await tx.execute(sql`update photo_spaces set position = 0 where id = ${spaceB}`)
  })
  expect(await paths()).toEqual(['b1', 'a2', 'u1', 'a1'])
})

test('refuses rows that make no sense', async () => {
  const set = (values: ReturnType<typeof sql>) =>
    refusal(db.owner.execute(sql`update property_photos set ${values} where path = 'a1'`))
  expect(await set(sql`width = null`), 'ready without its size').toBe('23514')
  expect(await set(sql`status = 'lost'`)).toBe('23514')
  expect(await set(sql`main_position = 5`)).toBe('23514')
  await db.owner.execute(sql`update property_photos set main_position = 0 where path = 'a2'`)
  expect(await set(sql`main_position = 0`), 'one photo for each main place').toBe('23505')
})

test('uploads that never finished are cleared, whoever they belong to', async () => {
  const pending = (path: string, hours: number) =>
    db.owner.execute(sql`update property_photos set status = 'uploading', upload_key = ${path},
      updated_at = now() - make_interval(hours => ${hours}) where path = ${path}`)
  await pending('a1', 25)
  await pending('a2', 23)
  await db.owner.execute(sql`update property_photos set updated_at = now() - interval '9 days'
    where path in ('b1', 'u1')`)
  const rows = await db.app.execute<{ key: string }>(
    sql`select clear_stale_uploads(now() - interval '24 hours') as key`,
  )
  expect(rows.map((row) => row.key)).toEqual(['a1'])
  const left = await db.owner.execute<{ path: string }>(
    sql`select path from property_photos order by position`,
  )
  expect(left.map((row) => row.path)).toEqual(['a2', 'b1', 'u1'])
})
