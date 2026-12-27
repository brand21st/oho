import type { Queue } from 'bullmq'

export const BOOKINGS_QUEUE = 'bookings'
export const EXPIRE_JOB = 'bookings.expire'
export const SWEEP_JOB = 'bookings.sweep'
const EVERY_MINUTE = 'bookings.sweep.minute'

export interface ExpireJob {
  tenantId: string
  propertyId: string
}

const OPTIONS = {
  attempts: 3,
  backoff: { type: 'exponential', delay: 1000 },
  removeOnComplete: true,
  removeOnFail: 200,
} as const

/** Frees a room the moment its hold runs out. Adding the same one again changes nothing. */
export function scheduleExpiry(queue: Queue, holdId: string, job: ExpireJob, delay: number) {
  const jobId = `expire-${holdId}`
  return queue.add(EXPIRE_JOB, job, { ...OPTIONS, jobId, delay: Math.max(0, delay) })
}

/** Catches every hold whose own job was lost or late. */
export async function scheduleSweep(queue: Queue) {
  const template = { name: SWEEP_JOB, opts: OPTIONS }
  await queue.upsertJobScheduler(EVERY_MINUTE, { every: 60_000 }, template)
  await queue.add(SWEEP_JOB, {}, OPTIONS) // the worker may have been off for a while
}
