import { BullModule, type RegisterQueueOptions } from '@nestjs/bullmq'
import type { Queue } from 'bullmq'

export const PHOTOS_QUEUE = 'photos'
export const PREPARE_JOB = 'photos.prepare'
export const REMOVE_JOB = 'photos.remove'
export const SWEEP_JOB = 'photos.sweep'
const HOURLY_SWEEP = 'photos.sweep.hourly'

export interface PrepareJob {
  photoId: string
  tenantId: string
}
export interface RemoveJob {
  keys: string[]
}

/** `options` are added for the API, which only puts jobs in. */
export const photosQueue = (retryMs = 2000, options: Partial<RegisterQueueOptions> = {}) =>
  BullModule.registerQueue({
    ...options,
    name: PHOTOS_QUEUE,
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: 'exponential', delay: retryMs },
      removeOnComplete: 50,
      removeOnFail: 200,
    },
  })

/** Turns an upload into the photo guests see. Ignored while the same photo is still waiting. */
export function enqueuePhoto(queue: Queue, photoId: string, tenantId: string) {
  const data: PrepareJob = { photoId, tenantId }
  return queue.add(PREPARE_JOB, data, { deduplication: { id: photoId } })
}

export function enqueueRemoval(queue: Queue, keys: string[]) {
  return queue.add(REMOVE_JOB, { keys } satisfies RemoveJob)
}

export function sweepNow(queue: Queue) {
  return queue.add(SWEEP_JOB, {})
}

/** Clears uploads that never finished, and prepares photos whose job was lost. */
export function scheduleSweep(queue: Queue) {
  return queue.upsertJobScheduler(
    HOURLY_SWEEP,
    { pattern: '20 * * * *', tz: 'Asia/Kolkata' },
    { name: SWEEP_JOB },
  )
}
