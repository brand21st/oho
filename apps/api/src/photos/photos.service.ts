import { createHash } from 'node:crypto'
import { AppError } from '@easybook/contracts'
import {
  type Arrangement,
  type CreateSpace,
  MAX_PHOTOS,
  MAX_SPACES,
  type OwnerPhoto,
  type OwnerSpace,
  type PhotoBoard,
  type UpdateSpace,
  type Upload,
  type UploadTicket,
} from '@easybook/contracts/photos'
import { type Db, lockProperty, schema, type Tx, withTenant } from '@easybook/db'
import { InjectQueue } from '@nestjs/bullmq'
import { Inject, Injectable, Logger } from '@nestjs/common'
import type { Queue } from 'bullmq'
import { and, asc, eq, inArray, sql } from 'drizzle-orm'
import { CLOCK, type Clock } from '../common/clock.js'
import { DB } from '../common/database.js'
import { recordChange } from '../events/record.js'
import { type Actor, assertPropertyAccess, notFound } from '../identity/actor.js'
import { StaysCache } from '../stays/stays.cache.js'
import { keyFromPath, OBJECT_STORE, type ObjectStore } from './object-store.js'
import { enqueuePhoto, enqueueRemoval, PHOTOS_QUEUE } from './photos.queue.js'

const { properties, propertyPhotos, photoSpaces } = schema

type Property = typeof properties.$inferSelect
type Photo = typeof propertyPhotos.$inferSelect
type Space = typeof photoSpaces.$inferSelect

@Injectable()
export class PhotosService {
  private readonly logger = new Logger('Photos')

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(StaysCache) private readonly cache: StaysCache,
    @Inject(OBJECT_STORE) private readonly store: ObjectStore,
    @InjectQueue(PHOTOS_QUEUE) private readonly queue: Queue,
  ) {}

  board(actor: Actor, propertyId: string): Promise<PhotoBoard> {
    return withTenant(this.db, actor.tenantId, async (tx) => {
      await this.property(tx, actor, propertyId)
      return boardView(await this.read(tx, propertyId))
    })
  }

  /** Makes room for a photo and says where to send its file. Safe to ask again. */
  async upload(actor: Actor, propertyId: string, input: Upload): Promise<UploadTicket> {
    const { id, spaceId, contentType } = input
    const uploadKey = `uploads/${actor.tenantId}/${id}`
    await this.change(actor, async (tx) => {
      await lockProperty(tx, propertyId)
      await this.property(tx, actor, propertyId)
      const [existing] = await tx.select().from(propertyPhotos).where(eq(propertyPhotos.id, id))
      if (existing) {
        if (existing.propertyId !== propertyId) throw notFound()
        if (existing.status !== 'uploading' && existing.status !== 'failed') {
          throw new AppError('INVALID_TRANSITION', 'This photo has already been added')
        }
        await tx
          .update(propertyPhotos)
          .set({ status: 'uploading', failure: null, uploadKey, updatedAt: this.clock.now() })
          .where(eq(propertyPhotos.id, id))
        return
      }
      const { photos, spaces } = await this.read(tx, propertyId)
      if (spaceId && !spaces.some((space) => space.id === spaceId)) {
        throw invalid('spaceId', 'This space is not there any more')
      }
      if (photos.length >= MAX_PHOTOS) {
        throw new AppError('PHOTO_LIMIT', `A property can have up to ${MAX_PHOTOS} photos`)
      }
      const [row] = await tx
        .insert(propertyPhotos)
        .values({
          id,
          tenantId: actor.tenantId,
          propertyId,
          spaceId,
          alt: '',
          position: nextPosition(photos),
          status: 'uploading',
          uploadKey,
          updatedAt: this.clock.now(),
        })
        .onConflictDoNothing({ target: propertyPhotos.id })
        .returning({ id: propertyPhotos.id })
      if (!row) throw notFound() // the id belongs to another business
      await this.record(tx, actor, propertyId, 'photo.create', 'photo', id, { spaceId })
    })
    return { photoId: id, ...(await this.store.signUpload(uploadKey, contentType)) }
  }

  /** The file has arrived, so the worker can prepare it. */
  async finish(actor: Actor, photoId: string): Promise<OwnerPhoto> {
    let photo = await withTenant(this.db, actor.tenantId, (tx) => this.photo(tx, actor, photoId))
    if (photo.status === 'ready') return photoView(photo)
    if (photo.status !== 'processing') {
      // Asked before the change, so a slow storage never keeps the property locked.
      if (!photo.uploadKey || !(await this.store.exists(photo.uploadKey))) {
        throw invalid('file', 'The photo has not arrived. Please send it again')
      }
      photo = await this.change(actor, async (tx) => {
        const [row] = await tx
          .update(propertyPhotos)
          .set({ status: 'processing', failure: null, updatedAt: this.clock.now() })
          .where(
            and(
              eq(propertyPhotos.id, photoId),
              inArray(propertyPhotos.status, ['uploading', 'failed']),
            ),
          )
          .returning()
        if (!row) return this.photo(tx, actor, photoId) // another request was first
        await this.record(tx, actor, row.propertyId, 'photo.finish', 'photo', photoId)
        return row
      })
    }
    // Also when it was already being prepared: the queue ignores a second job for the same photo,
    // and one that was lost starts again.
    if (photo.status === 'processing') await enqueuePhoto(this.queue, photoId, actor.tenantId)
    return photoView(photo)
  }

  describe(actor: Actor, photoId: string, description: string): Promise<OwnerPhoto> {
    return this.change(actor, async (tx) => {
      const { propertyId } = await this.photo(tx, actor, photoId)
      const [row] = await tx
        .update(propertyPhotos)
        .set({ alt: description, updatedAt: this.clock.now() })
        .where(eq(propertyPhotos.id, photoId))
        .returning()
      if (!row) throw notFound()
      const data = { description }
      await this.record(tx, actor, propertyId, 'photo.update', 'photo', photoId, data)
      return photoView(row)
    })
  }

  async remove(actor: Actor, photoId: string): Promise<void> {
    const keys = await this.change(actor, async (tx) => {
      const { propertyId } = await this.photo(tx, actor, photoId)
      await lockProperty(tx, propertyId)
      // The worker may be saving the finished photo right now, and then its file has to go as well.
      await tx.select().from(propertyPhotos).where(eq(propertyPhotos.id, photoId)).for('update')
      const photo = await this.photo(tx, actor, photoId)
      const { status } = await this.property(tx, actor, propertyId)
      const { photos } = await this.read(tx, propertyId)
      const isLast = !photos.some((p) => p.id !== photoId && p.status === 'ready')
      if (status === 'published' && photo.status === 'ready' && isLast) {
        throw new AppError('LAST_PHOTO', 'Guests can see this property, so it needs a photo')
      }
      await tx.delete(propertyPhotos).where(eq(propertyPhotos.id, photoId))
      await this.record(tx, actor, propertyId, 'photo.delete', 'photo', photoId)
      return [photo.uploadKey, keyFromPath(photo.path)].filter((key) => key !== null)
    })
    if (keys.length > 0) await this.discard(keys)
  }

  createSpace(actor: Actor, propertyId: string, input: CreateSpace): Promise<OwnerSpace> {
    return this.change(actor, async (tx) => {
      await lockProperty(tx, propertyId)
      await this.property(tx, actor, propertyId)
      const { spaces } = await this.read(tx, propertyId)
      if (spaces.length >= MAX_SPACES) {
        throw new AppError('PHOTO_LIMIT', `A property can have up to ${MAX_SPACES} spaces`)
      }
      const [row] = await tx
        .insert(photoSpaces)
        .values({ ...input, tenantId: actor.tenantId, propertyId, position: nextPosition(spaces) })
        .returning()
      const space = row as Space
      await this.record(tx, actor, propertyId, 'space.create', 'photo_space', space.id, input)
      return spaceView(space)
    })
  }

  updateSpace(actor: Actor, spaceId: string, input: UpdateSpace): Promise<OwnerSpace> {
    return this.change(actor, async (tx) => {
      const { propertyId } = await this.space(tx, actor, spaceId)
      const [row] = await tx
        .update(photoSpaces)
        .set({ ...input, updatedAt: this.clock.now() })
        .where(eq(photoSpaces.id, spaceId))
        .returning()
      if (!row) throw notFound()
      await this.record(tx, actor, propertyId, 'space.update', 'photo_space', spaceId, input)
      return spaceView(row)
    })
  }

  /** Its photos stay, after the other unsorted ones. */
  removeSpace(actor: Actor, spaceId: string): Promise<void> {
    return this.change(actor, async (tx) => {
      const { propertyId } = await this.space(tx, actor, spaceId)
      await lockProperty(tx, propertyId)
      const { name } = await this.space(tx, actor, spaceId)
      const { photos } = await this.read(tx, propertyId)
      const last = nextPosition(photos)
      await tx
        .update(propertyPhotos)
        .set({ spaceId: null, position: sql`${propertyPhotos.position} + ${last}` })
        .where(eq(propertyPhotos.spaceId, spaceId))
      await tx.delete(photoSpaces).where(eq(photoSpaces.id, spaceId))
      await this.record(tx, actor, propertyId, 'space.delete', 'photo_space', spaceId, { name })
    })
  }

  /** Saves the whole order, or nothing when someone else changed it first. */
  arrange(actor: Actor, propertyId: string, wanted: Arrangement): Promise<PhotoBoard> {
    return this.change(actor, async (tx) => {
      await lockProperty(tx, propertyId)
      await this.property(tx, actor, propertyId)
      const now = await this.read(tx, propertyId)
      if (boardView(now).version !== wanted.version) {
        throw new AppError('PHOTOS_CHANGED', 'Photos changed on another device')
      }
      const placed = [
        ...wanted.spaces.flatMap(({ id: spaceId, photos }) =>
          photos.map((id) => ({ id, spaceId: spaceId as string | null })),
        ),
        ...wanted.unsorted.map((id) => ({ id, spaceId: null })),
      ]
      const isComplete =
        sameIds(placed, now.photos) &&
        sameIds(wanted.spaces, now.spaces) &&
        new Set(wanted.main).size === wanted.main.length
      if (!isComplete) throw invalid('photos', 'Every photo and space must be there once')
      const ready = new Set(now.photos.filter((p) => p.status === 'ready').map((p) => p.id))
      if (!wanted.main.every((id) => ready.has(id))) {
        throw invalid('main', 'Only a photo that is ready can be a main photo')
      }
      const photoRows = placed.map((photo, position) => {
        const main = wanted.main.indexOf(photo.id)
        return { ...photo, position, main: main < 0 ? null : main }
      })
      const spaceRows = wanted.spaces.map(({ id }, position) => ({ id, position }))
      // One statement each, so two photos can swap places without breaking the rule that every
      // place is used once.
      await tx.execute(sql`
        update property_photos p
        set position = n.position, space_id = n."spaceId", main_position = n.main
        from jsonb_to_recordset(${JSON.stringify(photoRows)}::text::jsonb)
          as n(id uuid, "spaceId" uuid, position int, main int)
        where p.id = n.id and p.property_id = ${propertyId}`)
      await tx.execute(sql`
        update photo_spaces s set position = n.position
        from jsonb_to_recordset(${JSON.stringify(spaceRows)}::text::jsonb)
          as n(id uuid, position int)
        where s.id = n.id and s.property_id = ${propertyId}`)
      await this.record(tx, actor, propertyId, 'photos.arrange', 'property', propertyId)
      return boardView(await this.read(tx, propertyId))
    })
  }

  /** Changes show to guests at once, so saved searches are dropped after every one. */
  private async change<T>(actor: Actor, work: (tx: Tx) => Promise<T>): Promise<T> {
    const result = await withTenant(this.db, actor.tenantId, work)
    await this.cache.clear().catch(() => {}) // without Redis nothing is saved either
    return result
  }

  /** The photo is already gone for everyone, so this never fails the request. */
  private async discard(keys: string[]) {
    try {
      await enqueueRemoval(this.queue, keys)
    } catch {
      await this.store.remove(keys).catch((error: Error) => {
        this.logger.error(`Could not remove ${keys.join(', ')}: ${error.message}`)
      })
    }
  }

  private record(
    tx: Tx,
    actor: Actor,
    propertyId: string,
    action: string,
    entityType: 'property' | 'photo' | 'photo_space',
    entityId: string,
    data: Record<string, unknown> = {},
  ) {
    const { tenantId, userId: actorUserId } = actor
    const event = { type: 'property.changed' } as const
    const who = { tenantId, propertyId, actorUserId }
    return recordChange(tx, { ...who, action, entityType, entityId, data, event })
  }

  private async property(tx: Tx, actor: Actor, propertyId: string): Promise<Property> {
    assertPropertyAccess(actor, propertyId)
    const [row] = await tx.select().from(properties).where(eq(properties.id, propertyId))
    if (!row) throw notFound()
    return row
  }

  private async photo(tx: Tx, actor: Actor, photoId: string): Promise<Photo> {
    const [row] = await tx.select().from(propertyPhotos).where(eq(propertyPhotos.id, photoId))
    if (!row) throw notFound()
    assertPropertyAccess(actor, row.propertyId)
    return row
  }

  private async space(tx: Tx, actor: Actor, spaceId: string): Promise<Space> {
    const [row] = await tx.select().from(photoSpaces).where(eq(photoSpaces.id, spaceId))
    if (!row) throw notFound()
    assertPropertyAccess(actor, row.propertyId)
    return row
  }

  private async read(tx: Tx, propertyId: string) {
    const spaces = await tx
      .select()
      .from(photoSpaces)
      .where(eq(photoSpaces.propertyId, propertyId))
      .orderBy(asc(photoSpaces.position))
    const photos = await tx
      .select()
      .from(propertyPhotos)
      .where(eq(propertyPhotos.propertyId, propertyId))
      .orderBy(asc(propertyPhotos.position))
    return { spaces, photos }
  }
}

const invalid = (field: string, message: string) =>
  new AppError('VALIDATION_FAILED', 'Check the highlighted values', [{ field, message }])

const nextPosition = (rows: { position: number }[]) =>
  Math.max(-1, ...rows.map((row) => row.position)) + 1

const sameIds = (given: { id: string }[], own: { id: string }[]) => {
  const ids = new Set(given.map((item) => item.id))
  return given.length === own.length && own.every((item) => ids.has(item.id))
}

function boardView({ spaces, photos }: { spaces: Space[]; photos: Photo[] }): PhotoBoard {
  const sorted = [...spaces.map((space) => space.id), null].flatMap((id) =>
    photos.filter((photo) => photo.spaceId === id),
  )
  const main = photos
    .filter((photo) => photo.mainPosition !== null)
    .sort((a, b) => Number(a.mainPosition) - Number(b.mainPosition))
    .map((photo) => photo.id)
  const order = [spaces.map((s) => s.id), sorted.map((p) => [p.id, p.spaceId]), main]
  return {
    spaces: spaces.map(spaceView),
    photos: sorted.map(photoView),
    main,
    version: createHash('sha256').update(JSON.stringify(order)).digest('hex').slice(0, 32),
  }
}

const photoView = (photo: Photo): OwnerPhoto => ({
  id: photo.id,
  spaceId: photo.spaceId,
  status: photo.status,
  failure: photo.failure,
  path: photo.path,
  width: photo.width,
  height: photo.height,
  description: photo.alt,
})

const spaceView = ({ id, name, details }: Space): OwnerSpace => ({ id, name, details })
