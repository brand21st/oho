import type { Queue } from 'bullmq'

export const STAYS_QUEUE = 'stays'
export const REFRESH_JOB = 'stays.refresh'
export const DAILY_REFRESH = 'stays.refresh.daily'

const OPTIONS = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 2000 },
  removeOnComplete: 50,
  removeOnFail: 200,
} as const

/** Recalculates "From" prices and the list of public stays. */
export function enqueueRefresh(queue: Queue) {
  return queue.add(REFRESH_JOB, {}, OPTIONS)
}

/** Prices cover the next 60 days, so they move on just after midnight in India. */
export function scheduleDailyRefresh(queue: Queue) {
  return queue.upsertJobScheduler(
    DAILY_REFRESH,
    { pattern: '5 0 * * *', tz: 'Asia/Kolkata' },
    { name: REFRESH_JOB, opts: OPTIONS },
  )
}
