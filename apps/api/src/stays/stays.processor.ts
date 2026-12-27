import type { Db } from '@easybook/db'
import { indiaToday } from '@easybook/domain'
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq'
import { Inject, Logger, type OnApplicationBootstrap } from '@nestjs/common'
import type { Queue } from 'bullmq'
import { sql } from 'drizzle-orm'
import { CLOCK, type Clock } from '../common/clock.js'
import { DB } from '../common/database.js'
import { StaysCache } from './stays.cache.js'
import { enqueueRefresh, STAYS_QUEUE, scheduleDailyRefresh } from './stays.queue.js'

@Processor(STAYS_QUEUE)
export class StaysProcessor extends WorkerHost implements OnApplicationBootstrap {
  private readonly logger = new Logger('Stays')

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(StaysCache) private readonly cache: StaysCache,
    @InjectQueue(STAYS_QUEUE) private readonly queue: Queue,
  ) {
    super()
  }

  async onApplicationBootstrap() {
    await scheduleDailyRefresh(this.queue)
    await enqueueRefresh(this.queue) // catches up if the worker was off at midnight
  }

  async process(): Promise<number> {
    const today = indiaToday(this.clock.now())
    const rows = await this.db.execute<{ total: number }>(
      sql`select refresh_stay_index(${today}) as total`,
    )
    await this.cache.clear()
    const total = rows[0]?.total ?? 0
    this.logger.log(`Refreshed ${total} public stays`)
    return total
  }
}
