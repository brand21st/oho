import { BullModule } from '@nestjs/bullmq'
import type { Queue } from 'bullmq'

export const PHOTOS_QUEUE = 'photos'
export const PREPARE_JOB = 'photos.prepare'
export const REMOVE_JOB = 'photos.remove'
export const SWEEP_JOB = 'photos.sweep'
const DAILY_SWEEP = 'photos.sweep.daily'

export interface PrepareJob {
  photoId: string
  tenantId: string
}
export interface RemoveJob {
  keys: string[]
}

export const photosQueue = (retryMs = 2000) =>
  BullModule.registerQueue({
    name: PHOTOS_QUEUE,
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: 'exponential', delay: retryMs },
      removeOnComplete: 50,
      removeOnFail: 200,
    },
  })

/** Turns an upload into the photo guests see. */
export function enqueuePhoto(queue: Queue, photoId: string, tenantId: string) {
  return queue.add(PREPARE_JOB, { photoId, tenantId } satisfies PrepareJob)
}

export function enqueueRemoval(queue: Queue, keys: string[]) {
  return queue.add(REMOVE_JOB, { keys } satisfies RemoveJob)
}

export function sweepNow(queue: Queue) {
  return queue.add(SWEEP_JOB, {})
}

/** Clears uploads that never finished, at a quiet hour in India. */
export function scheduleDailySweep(queue: Queue) {
  return queue.upsertJobScheduler(
    DAILY_SWEEP,
    { pattern: '20 3 * * *', tz: 'Asia/Kolkata' },
    { name: SWEEP_JOB },
  )
}
