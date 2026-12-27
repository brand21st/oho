import { createHash } from 'node:crypto'
import { MAX_PHOTO_BYTES } from '@easybook/contracts/photos'
import { type Db, schema, withTenant } from '@easybook/db'
import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq'
import { Inject, Logger, type OnApplicationBootstrap } from '@nestjs/common'
import type { Job, Queue } from 'bullmq'
import { and, eq, sql } from 'drizzle-orm'
import { CLOCK, type Clock } from '../common/clock.js'
import { DB } from '../common/database.js'
import { recordChange } from '../events/record.js'
import { StaysCache } from '../stays/stays.cache.js'
import { OBJECT_STORE, type ObjectStore, pathOf } from './object-store.js'
import { cleanPhoto, PhotoProblem } from './photo-image.js'
import {
  enqueuePhoto,
  enqueueRemoval,
  PHOTOS_QUEUE,
  PREPARE_JOB,
  type PrepareJob,
  REMOVE_JOB,
  type RemoveJob,
  scheduleSweep,
} from './photos.queue.js'

const { propertyPhotos } = schema
const HOUR_MS = 60 * 60 * 1000

/** Two at once, because a large photo needs a few hundred megabytes while it is open. */
@Processor(PHOTOS_QUEUE, { concurrency: 2 })
export class PhotoProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger('Photos')

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(StaysCache) private readonly cache: StaysCache,
    @Inject(OBJECT_STORE) private readonly store: ObjectStore,
    @InjectQueue(PHOTOS_QUEUE) private readonly queue: Queue,
  ) {
    super()
  }

  async onApplicationBootstrap() {
    await scheduleSweep(this.queue)
  }

  async process(job: Job): Promise<void> {
    if (job.name === PREPARE_JOB) return this.prepare(job.data as PrepareJob)
    if (job.name === REMOVE_JOB) return this.store.remove((job.data as RemoveJob).keys)
    return this.sweep()
  }

  private async prepare({ photoId, tenantId }: PrepareJob) {
    const photo = await this.find(photoId, tenantId)
    if (photo?.status !== 'processing' || !photo.uploadKey) return
    const { uploadKey, propertyId } = photo
    let clean: Awaited<ReturnType<typeof cleanPhoto>>
    try {
      const upload = await this.store.read(uploadKey, MAX_PHOTO_BYTES)
      if (!upload) throw new PhotoProblem('unreadable')
      clean = await cleanPhoto(upload)
    } catch (error) {
      if (!(error instanceof PhotoProblem)) throw error // the storage failed, so try again
      await this.save(photoId, tenantId, {
        status: 'failed',
        failure: error.reason,
        uploadKey: null,
      })
      return this.discard([uploadKey])
    }
    const hash = createHash('sha256').update(clean.body).digest('hex').slice(0, 16)
    const key = `photos/${propertyId}/${photoId}-${hash}.webp`
    await this.store.publish(key, clean.body, 'image/webp')
    const path = pathOf(key)
    const saved = await this.save(photoId, tenantId, {
      status: 'ready',
      path,
      width: clean.width,
      height: clean.height,
      failure: null,
      uploadKey: null,
    })
    if (saved) {
      // Cached searches expire by themselves within minutes, so a failure here is not worth a retry.
      await this.cache.clear().catch(() => {})
      return this.discard([uploadKey])
    }
    // Deleted meanwhile, or another run of this job was first and made the same file.
    const now = await this.find(photoId, tenantId)
    await this.discard(now?.path === path ? [uploadKey] : [uploadKey, key])
  }

  private async sweep() {
    const hoursAgo = (hours: number) =>
      new Date(this.clock.now().getTime() - hours * HOUR_MS).toISOString()
    const stalled = await this.db.execute<{ photo_id: string; tenant_id: string }>(
      sql`select photo_id, tenant_id from stalled_photos(${hoursAgo(1)})`,
    )
    for (const photo of stalled) await enqueuePhoto(this.queue, photo.photo_id, photo.tenant_id)
    const rows = await this.db.execute<{ key: string }>(
      sql`select clear_stale_uploads(${hoursAgo(24)}) as key`,
    )
    if (rows.length > 0) await this.discard(rows.map((row) => row.key))
  }

  /** The database no longer knows these files, so a removal that fails is put in the queue. */
  private async discard(keys: string[]) {
    await this.store.remove(keys).catch(() => enqueueRemoval(this.queue, keys))
  }

  private find(photoId: string, tenantId: string) {
    return withTenant(this.db, tenantId, async (tx) => {
      const [row] = await tx.select().from(propertyPhotos).where(eq(propertyPhotos.id, photoId))
      return row
    })
  }

  /** False when the photo is gone or no longer waiting to be prepared. */
  private save(
    photoId: string,
    tenantId: string,
    values: Partial<typeof propertyPhotos.$inferInsert> & { status: 'ready' | 'failed' },
  ): Promise<boolean> {
    return withTenant(this.db, tenantId, async (tx) => {
      const rows = await tx
        .update(propertyPhotos)
        .set(values)
        .where(and(eq(propertyPhotos.id, photoId), eq(propertyPhotos.status, 'processing')))
        .returning({ propertyId: propertyPhotos.propertyId })
      const [row] = rows
      if (!row) return false
      await recordChange(tx, {
        tenantId,
        propertyId: row.propertyId,
        actorUserId: null,
        action: `photo.${values.status}`,
        entityType: 'photo',
        entityId: photoId,
        event: { type: 'property.changed' },
      })
      return true
    })
  }

  /** After the last attempt the owner sees that it failed. The upload stays, so they can retry. */
  @OnWorkerEvent('failed')
  async failed(job: Job | undefined, error: Error) {
    this.logger.error(`${job?.name} failed: ${error.message}`)
    if (job?.name !== PREPARE_JOB) return
    const isLast =
      job.attemptsMade >= (job.opts.attempts ?? 1) || error.name === 'UnrecoverableError'
    if (!isLast) return
    const { photoId, tenantId } = job.data as PrepareJob
    await this.save(photoId, tenantId, { status: 'failed' }).catch((reason: Error) =>
      this.logger.error(`A photo could not be marked as failed: ${reason.message}`),
    )
  }
}
