import { randomUUID } from 'node:crypto'
import type { Arrangement, OwnerPhoto, OwnerSpace, PhotoBoard } from '@easybook/contracts/photos'
import { schema } from '@easybook/db'
import { getQueueToken } from '@nestjs/bullmq'
import type { INestApplicationContext } from '@nestjs/common'
import { PATH_METADATA } from '@nestjs/common/constants.js'
import type { Queue } from 'bullmq'
import { count, eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import { OBJECT_STORE, type ObjectStore } from '../src/photos/object-store.js'
import { PhotosController } from '../src/photos/photos.controller.js'
import { PHOTOS_QUEUE } from '../src/photos/photos.queue.js'
import { StaysCache } from '../src/stays/stays.cache.js'
import { createWorker } from '../src/worker-app.js'
import { startTestApp, type TestApp } from './helpers.js'
import { addMember, seedHotel, type TestHotel } from './hotel.js'
import { picture } from './pictures.js'

const { propertyPhotos, photoSpaces, auditLog, outbox } = schema

let app: TestApp
let worker: INestApplicationContext | undefined
let queue: Queue
let store: ObjectStore
beforeAll(async () => {
  app = await startTestApp({ demo: false })
  queue = app.api.get(getQueueToken(PHOTOS_QUEUE), { strict: false })
  store = app.api.get(OBJECT_STORE)
})
afterAll(async () => {
  await worker?.close()
  await app?.close()
})

type Send = Parameters<TestApp['send']>
const as = (token: string) => (method: Send[0], path: string, body?: unknown) =>
  app.send(method, `/api/${path}`, { token, body })
const upload = (values = {}) => ({
  id: randomUUID() as string,
  spaceId: null as string | null,
  contentType: 'image/jpeg',
  bytes: 1000,
  ...values,
})

/** Puts ready photos straight into the database, as if they had been uploaded. */
async function ready(hotel: TestHotel, total: number, spaceId: string | null = null) {
  const { tenantId, propertyId } = hotel
  const [last] = await app.db.owner
    .select({ n: count() })
    .from(propertyPhotos)
    .where(eq(propertyPhotos.propertyId, propertyId))
  const rows = Array.from({ length: total }, (_, i) => {
    const id = randomUUID()
    const path = `/media/photos/${propertyId}/${id}.webp`
    const position = (last?.n ?? 0) + i
    return { id, tenantId, propertyId, spaceId, path, alt: '', width: 4, height: 3, position }
  })
  await app.db.owner.insert(propertyPhotos).values(rows)
  return rows.map((row) => row.id)
}
const board = async (hotel: TestHotel): Promise<PhotoBoard> =>
  (await as(hotel.ownerToken)('GET', `properties/${hotel.propertyId}/photos`)).body
const addSpace = async (hotel: TestHotel, name: string): Promise<OwnerSpace> =>
  (
    await as(hotel.ownerToken)('POST', `properties/${hotel.propertyId}/photo-spaces`, {
      name,
      details: '',
    })
  ).body
const arrangementOf = ({ version, main, spaces, photos }: PhotoBoard): Arrangement => {
  const inSpace = (id: string | null) => photos.filter((p) => p.spaceId === id).map((p) => p.id)
  return {
    version,
    main,
    spaces: spaces.map(({ id }) => ({ id, photos: inSpace(id) })),
    unsorted: inSpace(null),
  }
}
/** New stays appear for guests at the next refresh. */
const publish = () => app.db.app.execute(sql`select refresh_stay_index('2027-01-04')`)
const row = async (id: string) =>
  (await app.db.owner.select().from(propertyPhotos).where(eq(propertyPhotos.id, id)))[0]

/** Everything an owner's phone does to add one photo, except the last step. */
async function send(hotel: TestHotel, input = upload()) {
  const ticket = await as(hotel.ownerToken)('POST', `properties/${hotel.propertyId}/photos`, input)
  expect(ticket.status).toBe(201)
  const sent = await app.api.inject({
    method: 'PUT',
    url: ticket.body.url.replace(/^https?:\/\/[^/]+/, ''),
    headers: ticket.body.headers,
    payload: await picture(300, 200),
  })
  expect(sent.statusCode).toBe(200)
  return ticket.body.photoId as string
}

test('a photo goes from the phone to the page guests see', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  await publish()
  const space = await addSpace(hotel, 'Garden')
  const id = await send(hotel, upload({ spaceId: space.id }))
  const finished = await as(hotel.ownerToken)('POST', `photos/${id}/finish`)
  expect(finished.status).toBe(200)
  expect(finished.body).toEqual({
    id,
    spaceId: space.id,
    status: 'processing',
    failure: null,
    path: null,
    width: null,
    height: null,
    description: '',
  } satisfies OwnerPhoto)
  worker = await createWorker(app.config, { ...app.options, photoRetryMs: 1 })
  await expect.poll(async () => (await row(id))?.status, { timeout: 10_000 }).toBe('ready')
  await worker.close()
  worker = undefined
  const { body } = await app.get(`/api/public/stays/${hotel.slug}`)
  expect(body.photos).toMatchObject([{ width: 300, height: 200, alt: 'Garden at Test Stay' }])
  expect(body.spaces).toEqual([{ name: 'Garden', details: '', photos: [0] }])
  expect((await app.api.inject(body.photos[0].path)).statusCode).toBe(200)
  const said = await app.db.owner
    .select()
    .from(auditLog)
    .where(eq(auditLog.entityId, id))
    .orderBy(auditLog.createdAt)
  expect(said.map(({ action, actorUserId }) => [action, actorUserId])).toEqual([
    ['photo.create', hotel.ownerId],
    ['photo.finish', hotel.ownerId],
    ['photo.ready', null],
  ])
})

test('asking twice for the same photo makes one, and never touches another business', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  const other = await seedHotel(app, { units: 1 })
  const input = upload()
  const path = `properties/${hotel.propertyId}/photos`
  const first = await as(hotel.ownerToken)('POST', path, input)
  const again = await as(hotel.ownerToken)('POST', path, input)
  expect([first.status, again.status]).toEqual([201, 201])
  expect(again.body.photoId).toBe(input.id)
  expect((await board(hotel)).photos).toHaveLength(1)
  const stranger = await as(other.ownerToken)(
    'POST',
    `properties/${other.propertyId}/photos`,
    input,
  )
  expect(stranger.status).toBe(404)
  expect((await board(other)).photos).toEqual([])
  const sibling = await seedHotel(app, { units: 1, tenantId: hotel.tenantId })
  const moved = await as(hotel.ownerToken)('POST', `properties/${sibling.propertyId}/photos`, input)
  expect(moved.status).toBe(404)
})

test('a photo that is already there is not replaced', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  const [id] = await ready(hotel, 1)
  const path = `properties/${hotel.propertyId}/photos`
  const answer = await as(hotel.ownerToken)('POST', path, upload({ id }))
  expect(answer.body.error?.code).toBe('INVALID_TRANSITION')
  expect((await row(id as string))?.status).toBe('ready')
})

test('finishing needs the file, and finishing twice prepares it once', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  const owner = as(hotel.ownerToken)
  const empty = upload()
  await owner('POST', `properties/${hotel.propertyId}/photos`, empty)
  const early = await owner('POST', `photos/${empty.id}/finish`)
  expect([early.status, early.body.error.code]).toEqual([422, 'VALIDATION_FAILED'])
  expect((await row(empty.id))?.status).toBe('uploading')

  const id = await send(hotel)
  const answers = await Promise.all([1, 2].map(() => owner('POST', `photos/${id}/finish`)))
  expect(answers.map((a) => a.body.status)).toEqual(['processing', 'processing'])
  await owner('POST', `photos/${id}/finish`)
  const jobs = await queue.getJobs(['waiting', 'delayed', 'active'])
  expect(jobs.filter((job) => job.data.photoId === id)).toHaveLength(1)
})

test('a failed photo can be sent again', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  const input = upload()
  await send(hotel, input)
  await app.db.owner
    .update(propertyPhotos)
    .set({ status: 'failed', failure: 'unreadable', uploadKey: null })
    .where(eq(propertyPhotos.id, input.id))
  const stuck = await as(hotel.ownerToken)('POST', `photos/${input.id}/finish`)
  expect(stuck.status, 'its file is gone').toBe(422)
  await send(hotel, input)
  const [photo] = (await board(hotel)).photos
  expect(photo).toMatchObject({ id: input.id, status: 'uploading', failure: null })
})

test('says why a file cannot be added', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  const other = await seedHotel(app, { units: 1 })
  const post = async (values: object) => {
    const path = `properties/${hotel.propertyId}/photos`
    const { status, body } = await as(hotel.ownerToken)('POST', path, upload(values))
    return [status, body.error.details[0].message]
  }
  expect(await post({ contentType: 'image/heic' })).toEqual([
    422,
    'Please upload a JPG, PNG or WebP photo',
  ])
  expect(await post({ bytes: 15_000_001 })).toEqual([422, 'Photos can be up to 15 MB'])
  const theirs = await addSpace(other, 'Pool')
  expect(await post({ spaceId: theirs.id })).toEqual([422, 'This space is not there any more'])
})

test('stops at 100 photos and 30 spaces, also when two arrive together', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  const owner = as(hotel.ownerToken)
  await ready(hotel, 99)
  await app.db.owner.insert(photoSpaces).values(
    Array.from({ length: 29 }, (_, position) => ({
      tenantId: hotel.tenantId,
      propertyId: hotel.propertyId,
      name: `Space ${position}`,
      position,
    })),
  )
  const both = async (path: string, body: () => unknown) => {
    const answers = await Promise.all(
      [1, 2].map(() => owner('POST', `properties/${hotel.propertyId}/${path}`, body())),
    )
    return answers.map((a) => a.body.error?.code ?? a.status).sort()
  }
  expect(await both('photos', upload)).toEqual([201, 'PHOTO_LIMIT'])
  expect(await both('photo-spaces', () => ({ name: 'Pool', details: '' }))).toEqual([
    201,
    'PHOTO_LIMIT',
  ])
})

test('saves the order, the spaces and the main photos', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  const [pool, garden] = [await addSpace(hotel, 'Pool'), await addSpace(hotel, 'Garden')]
  const [a, b, c, d] = (await ready(hotel, 4)) as [string, string, string, string]
  const before = await board(hotel)
  const wanted = {
    version: before.version,
    main: [c, a],
    spaces: [
      { id: garden.id, photos: [d, a] },
      { id: pool.id, photos: [c] },
    ],
    unsorted: [b],
  }
  const put = as(hotel.ownerToken)
  const saved = await put('PUT', `properties/${hotel.propertyId}/photo-order`, wanted)
  expect(saved.status).toBe(200)
  expect(arrangementOf(saved.body)).toEqual({ ...wanted, version: saved.body.version })
  expect(saved.body.version).not.toBe(before.version)
  expect(saved.body.photos.map((p: OwnerPhoto) => p.id)).toEqual([d, a, c, b])
  expect(await board(hotel)).toEqual(saved.body)
  await publish()
  const { body } = await app.get(`/api/public/stays/${hotel.slug}`)
  expect(body.photos.map((p: { path: string }) => p.path.slice(-41, -5))).toEqual([c, a, d, b])

  const described = await put('PATCH', `photos/${a}`, { description: '  Roses  ' })
  expect(described.body.description).toBe('Roses')
  expect((await board(hotel)).version, 'words do not count').toBe(saved.body.version)
})

test('refuses an old or impossible order and changes nothing', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  const sibling = await seedHotel(app, { units: 1, tenantId: hotel.tenantId })
  const [foreign] = (await ready(sibling, 1)) as [string]
  const space = await addSpace(hotel, 'Pool')
  const photos = await ready(hotel, 6)
  const waiting = upload()
  await as(hotel.ownerToken)('POST', `properties/${hotel.propertyId}/photos`, waiting)
  const now = await board(hotel)
  const good = arrangementOf(now)
  const all = [...photos, waiting.id]
  const refuse = async (change: Partial<Arrangement>) => {
    const path = `properties/${hotel.propertyId}/photo-order`
    const { status, body } = await as(hotel.ownerToken)('PUT', path, { ...good, ...change })
    expect(await board(hotel)).toEqual(now)
    return [status, body.error?.code]
  }
  const invalid = [422, 'VALIDATION_FAILED']
  expect(await refuse({ version: 'old' })).toEqual([409, 'PHOTOS_CHANGED'])
  expect(await refuse({ unsorted: all.slice(1) }), 'one is missing').toEqual(invalid)
  expect(await refuse({ unsorted: [...all, all[0] as string] }), 'one is twice').toEqual(invalid)
  expect(await refuse({ unsorted: [...all.slice(1), foreign] })).toEqual(invalid)
  expect(await refuse({ spaces: [] })).toEqual(invalid)
  expect(await refuse({ spaces: [...good.spaces, ...good.spaces] })).toEqual(invalid)
  expect(await refuse({ spaces: [...good.spaces, { id: randomUUID(), photos: [] }] })).toEqual(
    invalid,
  )
  expect(await refuse({ main: photos }), 'six main photos').toEqual(invalid)
  expect(await refuse({ main: [waiting.id] }), 'not ready').toEqual(invalid)
  expect(await refuse({ main: [photos[0], photos[0]] as string[] })).toEqual(invalid)
  expect(await refuse({ main: [foreign] })).toEqual(invalid)
  expect(space.id).toBe(good.spaces[0]?.id)
})

test('two people arranging at once: the second is told', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  const photos = await ready(hotel, 3)
  const good = arrangementOf(await board(hotel))
  const path = `properties/${hotel.propertyId}/photo-order`
  const answers = await Promise.all([
    as(hotel.ownerToken)('PUT', path, { ...good, unsorted: photos.toReversed() }),
    as(hotel.ownerToken)('PUT', path, { ...good, main: [photos[1]] }),
  ])
  expect(answers.map((a) => a.status).sort()).toEqual([200, 409])
  expect((await board(hotel)).photos).toHaveLength(3)
})

test('deleting a space keeps its photos, after the other unsorted ones', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  const space = await addSpace(hotel, 'Pool')
  const inside = await ready(hotel, 2, space.id)
  const outside = await ready(hotel, 2)
  const owner = as(hotel.ownerToken)
  const renamed = await owner('PATCH', `photo-spaces/${space.id}`, { name: 'Pool deck' })
  expect(renamed.body).toEqual({ id: space.id, name: 'Pool deck', details: '' })
  expect((await owner('DELETE', `photo-spaces/${space.id}`)).status).toBe(204)
  const after = await board(hotel)
  expect(after.spaces).toEqual([])
  expect(arrangementOf(after).unsorted).toEqual([...outside, ...inside])
})

test('a published property keeps one photo, and deleted files are removed', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  const [first, last] = (await ready(hotel, 2)) as [string, string]
  const waiting = upload()
  const owner = as(hotel.ownerToken)
  await owner('POST', `properties/${hotel.propertyId}/photos`, waiting)
  const path = (await row(first))?.path as string
  expect((await owner('DELETE', `photos/${first}`)).status).toBe(204)
  const jobs = await queue.getJobs(['waiting'])
  expect(jobs.map((job) => job.data.keys)).toContainEqual([path.replace('/media/', '')])
  const kept = await owner('DELETE', `photos/${last}`)
  expect([kept.status, kept.body.error.code]).toEqual([409, 'LAST_PHOTO'])
  expect((await owner('DELETE', `photos/${waiting.id}`)).status).toBe(204)
  const draft = await seedHotel(app, { units: 1, status: 'draft' })
  const [only] = await ready(draft, 1)
  expect((await as(draft.ownerToken)('DELETE', `photos/${only}`)).status).toBe(204)
})

test('a demo photo, which is part of the website, is never removed from storage', async () => {
  const hotel = await seedHotel(app, { units: 1, status: 'draft' })
  const [id] = (await ready(hotel, 1)) as [string]
  const path = '/demo/goa-palm-house.jpg'
  await app.db.owner.update(propertyPhotos).set({ path }).where(eq(propertyPhotos.id, id))
  const removed = vi.spyOn(store, 'remove')
  const add = vi.spyOn(queue, 'add')
  expect((await as(hotel.ownerToken)('DELETE', `photos/${id}`)).status).toBe(204)
  expect(add).not.toHaveBeenCalled()
  expect(removed).not.toHaveBeenCalled()
  add.mockRestore()
  removed.mockRestore()
})

test('only owners and managers of this property may use any of these', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  const sibling = await seedHotel(app, { units: 1, tenantId: hotel.tenantId })
  const space = await addSpace(hotel, 'Pool')
  const [photo] = await ready(hotel, 1)
  const [frontDesk, housekeeping, elsewhere, manager] = await Promise.all([
    addMember(app, hotel, 'front_desk'),
    addMember(app, hotel, 'housekeeping'),
    addMember(app, hotel, 'manager', [sibling.propertyId]),
    addMember(app, hotel, 'manager', [hotel.propertyId]),
  ])
  const bodies: Record<string, unknown> = {
    'POST properties/:id/photos': upload(),
    'PATCH photos/:id': { description: 'x' },
    'POST properties/:id/photo-spaces': { name: 'x', details: '' },
    'PATCH photo-spaces/:id': { name: 'x' },
    'PUT properties/:id/photo-order': arrangementOf(await board(hotel)),
  }
  const names = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'] as const
  const routes = Object.getOwnPropertyNames(PhotosController.prototype).flatMap((name) => {
    const handler = PhotosController.prototype[name as keyof PhotosController]
    const path = name !== 'constructor' && Reflect.getMetadata(PATH_METADATA, handler)
    return path ? [{ method: names[Reflect.getMetadata('method', handler)], path }] : []
  })
  expect(routes).toHaveLength(9)
  for (const { method, path } of routes) {
    const id = path.startsWith('properties/')
      ? hotel.propertyId
      : path.startsWith('photos/')
        ? photo
        : space.id
    const call = async (token: string) =>
      (await as(token)(method as Send[0], path.replace(':id', id), bodies[`${method} ${path}`]))
        .status
    const which = `${method} ${path}`
    expect(await call(frontDesk), which).toBe(403)
    expect(await call(housekeeping), which).toBe(403)
    expect(await call(elsewhere), which).toBe(404)
  }
  const path = `properties/${hotel.propertyId}/photos`
  expect((await as(manager)('GET', path)).body).toEqual(await board(hotel))
})

test('every change is written down once, announced and shown to guests', async () => {
  const hotel = await seedHotel(app, { units: 1 })
  const owner = as(hotel.ownerToken)
  const photos = await ready(hotel, 2)
  const clear = vi.spyOn(app.api.get(StaysCache), 'clear')
  const total = async (table: typeof auditLog | typeof outbox) =>
    (
      await app.db.owner
        .select({ n: count() })
        .from(table)
        .where(eq(table.tenantId, hotel.tenantId))
    )[0]?.n
  const change = async (method: Send[0], path: string, body?: unknown) => {
    clear.mockClear()
    const before = [await total(auditLog), await total(outbox)]
    const answer = await owner(method, path, body)
    expect(answer.status, answer.text).toBeLessThan(300)
    expect([await total(auditLog), await total(outbox)], `${method} ${path}`).toEqual(
      before.map((n) => Number(n) + 1),
    )
    expect(clear, `${method} ${path}`).toHaveBeenCalled()
    return answer.body
  }
  const property = `properties/${hotel.propertyId}`
  const space = await change('POST', `${property}/photo-spaces`, { name: 'Pool', details: '' })
  await change('PATCH', `photo-spaces/${space.id}`, { details: 'Heated' })
  await change('PATCH', `photos/${photos[0]}`, { description: 'Sunset' })
  const arrangement = arrangementOf(await board(hotel))
  await change('PUT', `${property}/photo-order`, { ...arrangement, main: [photos[1]] })
  await change('DELETE', `photos/${photos[0]}`)
  await change('DELETE', `photo-spaces/${space.id}`)
  const types = await app.db.owner
    .selectDistinct({ type: outbox.type })
    .from(outbox)
    .where(eq(outbox.tenantId, hotel.tenantId))
  expect(types).toEqual([{ type: 'property.changed' }])
  clear.mockRestore()
})

test('a photo that becomes ready while it is deleted leaves no public file', async () => {
  const hotel = await seedHotel(app, { units: 1, status: 'draft' })
  const [id] = (await ready(hotel, 1)) as [string]
  const key = `photos/${hotel.propertyId}/${id}.webp`
  const isIt = eq(propertyPhotos.id, id)
  await app.db.owner
    .update(propertyPhotos)
    .set({ status: 'processing', path: null, width: null, height: null, uploadKey: 'uploads/x' })
    .where(isIt)
  let removed: ReturnType<ReturnType<typeof as>> | undefined
  await app.db.owner.transaction(async (tx) => {
    const path = `/media/${key}`
    const values = { status: 'ready' as const, path, width: 4, height: 3, uploadKey: null }
    await tx.update(propertyPhotos).set(values).where(isIt)
    removed = as(hotel.ownerToken)('DELETE', `photos/${id}`)
    await new Promise((resolve) => setTimeout(resolve, 500))
  })
  expect((await removed)?.status).toBe(204)
  const jobs = await queue.getJobs(['waiting'])
  expect(jobs.flatMap((job) => job.data.keys)).toContain(key)
})

test('without Redis a photo can be deleted, and finishing says to try again', async () => {
  const offline = await startTestApp({ redisUrl: 'redis://127.0.0.1:1/5', demo: false })
  const online = app
  try {
    app = offline
    const hotel = await seedHotel(app, { units: 1, status: 'draft' })
    const files = offline.api.get<ObjectStore>(OBJECT_STORE)
    const [id] = (await ready(hotel, 1)) as [string]
    const key = `photos/${hotel.propertyId}/${id}.webp`
    await files.publish(key, Buffer.from('x'), 'image/webp')
    const started = performance.now()
    expect((await as(hotel.ownerToken)('DELETE', `photos/${id}`)).status).toBe(204)
    expect(await files.read(key, 10), 'removed at once instead').toBeNull()
    const sent = await send(hotel)
    expect((await as(hotel.ownerToken)('POST', `photos/${sent}/finish`)).status).toBe(500)
    expect(performance.now() - started).toBeLessThan(4000)
  } finally {
    app = online
    await offline.close()
  }
})
