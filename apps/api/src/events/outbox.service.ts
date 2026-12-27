import type { Db } from '@easybook/db'
import { InjectQueue } from '@nestjs/bullmq'
import { Inject, Injectable } from '@nestjs/common'
import type { Queue } from 'bullmq'
import { sql } from 'drizzle-orm'
import { BOOKINGS_QUEUE, scheduleExpiry } from '../bookings/bookings.queue.js'
import { CLOCK, type Clock } from '../common/clock.js'
import { DB } from '../common/database.js'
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

/** Sends the changes saved with each booking. One may be sent twice, but none is lost. */
@Injectable()
export class OutboxService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(EventPublisher) private readonly publisher: Pick<EventPublisher, 'publish'>,
    @InjectQueue(BOOKINGS_QUEUE) private readonly queue: Queue,
  ) {}

  /** Sends the oldest events first. After a failure, the rest wait for the next run. */
  async publishPending(limit: number): Promise<number> {
    let failure: unknown
    const sent = await this.db.transaction(async (tx) => {
      const rows = await tx.execute<OutboxRow>(sql`select * from claim_outbox(${limit})`)
      const ids: string[] = []
      for (const row of rows) {
        try {
          await this.send(row)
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

  private async send(row: OutboxRow): Promise<void> {
    const { id, tenant_id: tenantId, property_id: propertyId } = row
    const { bookingId, from, to, expiresAt } = row.payload
    const type = LIVE_TYPES[row.type]
    if (type) {
      const event: LiveEvent = { id, type, propertyId, bookingId, from, to }
      await this.publisher.publish(propertyChannel(propertyId), event)
    }
    if (bookingId && expiresAt) {
      const delay = Date.parse(expiresAt) - this.clock.now().getTime()
      // The queue waits for Redis without end, and this holds a database transaction open.
      await within(
        QUEUE_TIMEOUT_MS,
        scheduleExpiry(
          this.queue,
          `${bookingId}-${Date.parse(expiresAt)}`,
          { tenantId, propertyId },
          delay,
        ),
      )
    }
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
