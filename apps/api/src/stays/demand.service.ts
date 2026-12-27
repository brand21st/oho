import { createHash } from 'node:crypto'
import type { RoomPrice, UnavailableReason } from '@easybook/contracts'
import type { Db } from '@easybook/db'
import { indiaToday } from '@easybook/domain'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { sql } from 'drizzle-orm'
import { CLOCK, type Clock } from '../common/clock.js'
import { DB } from '../common/database.js'
import { StaysCache } from './stays.cache.js'
import type { StayDates } from './stays.service.js'

/** The nearest to a booking first: a full room was wanted more than one that is too small. */
const REASONS: UnavailableReason[] = ['sold_out', 'min_nights', 'too_many_guests']

/** Remembers dates that guests wanted and could not have, for pricing advice. */
@Injectable()
export class DemandService {
  private readonly logger = new Logger('Demand')

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(StaysCache) private readonly cache: StaysCache,
  ) {}

  /** Counts each visitor's search once a day, and never fails the search it belongs to. */
  async record(
    slug: string,
    { checkIn, checkOut, guests = 1 }: StayDates,
    rooms: RoomPrice[],
    visitor: string,
  ): Promise<void> {
    if (!checkIn || !checkOut || rooms.some((room) => !room.unavailable)) return
    const reason = REASONS.find((name) => rooms.some((room) => room.unavailable?.reason === name))
    if (!reason) return
    const today = indiaToday(this.clock.now())
    const search = [today, slug, checkIn, checkOut, guests, visitor].join('/')
    const id = createHash('sha256').update(search).digest('base64url')
    try {
      if (!(await this.cache.isFirst(`miss:${id}`))) return
      await this.db.execute(
        sql`select record_demand_miss(${slug}, ${today}, ${checkIn}, ${checkOut}, ${guests}, ${reason})`,
      )
    } catch (error) {
      this.logger.warn(`Missed search not saved: ${error instanceof Error ? error.message : error}`)
    }
  }
}
