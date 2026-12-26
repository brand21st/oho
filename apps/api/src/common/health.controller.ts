import type { Db } from '@easybook/db'
import { Controller, Get, Inject, Res } from '@nestjs/common'
import { sql } from 'drizzle-orm'
import type { FastifyReply } from 'fastify'
import type { Redis } from 'ioredis'
import { DB } from './database.js'
import { CACHE_REDIS } from './tokens.js'

@Controller('api/health')
export class HealthController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CACHE_REDIS) private readonly redis: Redis,
  ) {}

  /** Redis may be down without stopping the API; Postgres may not. */
  @Get()
  async check(@Res({ passthrough: true }) reply: FastifyReply) {
    const works = (check: PromiseLike<unknown>) =>
      Promise.resolve(check).then(
        () => true,
        () => false,
      )
    const [database, redis] = await Promise.all([
      works(this.db.execute(sql`select 1`)),
      works(this.redis.ping()),
    ])
    reply.status(database ? 200 : 503).header('cache-control', 'no-store')
    return { ok: database, database, redis }
  }
}
