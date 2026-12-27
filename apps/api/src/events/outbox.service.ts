import type { Db } from '@easybook/db'
import { InjectQueue } from '@nestjs/bullmq'
import { Inject, Injectable, Logger } from '@nestjs/common'
import type { Queue } from 'bullmq'
import { sql } from 'drizzle-orm'
import { BOOKINGS_QUEUE, scheduleExpiry } from '../bookings/bookings.queue.js'
import { CLOCK, type Clock } from '../common/clock.js'
import { DB } from '../common/database.js'
import { describeError } from '../common/describe-error.js'
import { EventPublisher, type LiveEvent, propertyChannel } from './publisher.js'
import type { ChangeEvent } from './record.js'

const QUEUE_TIMEOUT_MS = 2000

const LIVE_TYPES: Record<ChangeEvent['type'], LiveEvent['type'] | undefined> = {
  'booking.created': 'booking.changed',
  'booking.changed': 'booking.changed',
  'inventory.changed': 'inventory.changed',
  'unit.changed': 'unit.changed',
  'property.changed': undefined, // no open screen waits for this
}

type OutboxRow = {
  id: string
  tenant_id: string
  property_id: string
  type: ChangeEvent['type']
  payload: Omit<ChangeEvent, 'type'>
}

interface Message {
  tenantId: string
  propertyId: string
  event?: LiveEvent
  /** When to look whether the hold was paid. */
  expiry?: { bookingId: string; endsAt: number }
}

/** Sends the changes saved with each booking. One may be sent twice, but none is lost. */
@Injectable()
export class OutboxService {
  private readonly logger = new Logger('Events')

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(EventPublisher) private readonly publisher: Pick<EventPublisher, 'publish'>,
    @InjectQueue(BOOKINGS_QUEUE) private readonly queue: Queue,
  ) {}

  /** Sends the oldest events first. When Redis fails, the rest wait for the next run. */
  async publishPending(limit: number): Promise<number> {
    let failure: unknown
    const sent = await this.db.transaction(async (tx) => {
      const rows = await tx.execute<OutboxRow>(sql`select * from claim_outbox(${limit})`)
      const ids: string[] = []
      for (const row of rows) {
        let message: Message
        try {
          message = this.read(row)
        } catch (error) {
          // It would fail for ever, and keep every later event of every property waiting.
          this.logger.error(`Event ${row.id} cannot be sent: ${describeError(error)}`)
          ids.push(row.id)
          continue
        }
        try {
          await this.send(message)
        } catch (error) {
          failure = error ?? new Error('Not sent')
          break
        }
        ids.push(row.id)
      }
      if (ids.length > 0) {
        const list = sql.join(
          ids.map((id) => sql`${id}`),
          sql`, `,
        )
        await tx.execute(sql`select mark_outbox_published(array[${list}]::uuid[])`)
      }
      return ids.length
    })
    if (failure) throw failure
    return sent
  }

  private read(row: OutboxRow): Message {
    const { id, tenant_id: tenantId, property_id: propertyId } = row
    const { bookingId, from, to, expiresAt } = row.payload
    const type = LIVE_TYPES[row.type]
    const message: Message = { tenantId, propertyId }
    if (type) message.event = { id, type, propertyId, bookingId, from, to }
    if (bookingId && expiresAt) {
      const endsAt = Date.parse(expiresAt)
      if (Number.isNaN(endsAt)) throw new Error('The end of the hold is not a time')
      message.expiry = { bookingId, endsAt }
    }
    return message
  }

  private async send({ tenantId, propertyId, event, expiry }: Message): Promise<void> {
    if (event) await this.publisher.publish(propertyChannel(propertyId), event)
    if (!expiry) return
    const { bookingId, endsAt } = expiry
    const delay = endsAt - this.clock.now().getTime()
    const job = scheduleExpiry(
      this.queue,
      `${bookingId}-${endsAt}`,
      { tenantId, propertyId },
      delay,
    )
    // The queue waits for Redis without end, and this holds a database transaction open.
    await within(QUEUE_TIMEOUT_MS, job)
  }
}

async function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('The queue did not answer')), ms)
  })
  try {
    return await Promise.race([work, late])
  } finally {
    clearTimeout(timer)
  }
}
