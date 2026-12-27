import { createTenantSchema } from '@easybook/contracts/schemas'
import { type Db, schema, withTenant } from '@easybook/db'
import { Body, Controller, Inject, Post } from '@nestjs/common'
import { sql } from 'drizzle-orm'
import { DB } from '../common/database.js'
import { ZodPipe } from '../common/zod.pipe.js'
import { CurrentUser, SignedIn } from './auth.guard.js'

@Controller('api/tenants')
export class TenantsController {
  constructor(@Inject(DB) private readonly db: Db) {}

  /** A person owns one business, so asking again returns the first one. */
  @Post()
  @SignedIn()
  async create(
    @CurrentUser() userId: string,
    @Body(new ZodPipe(createTenantSchema)) { name }: { name: string },
  ): Promise<{ id: string; name: string }> {
    const tenantId = await this.db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`tenant.create/${userId}`}, 0))`,
      )
      const rows = await tx.execute<{ id: string }>(sql`
        select tenant_id as id from memberships_for(${userId}) where role = 'owner' limit 1`)
      if (rows[0]) return rows[0].id
      const made = await tx.execute<{ id: string }>(
        sql`select create_tenant(${userId}, ${name}) as id`,
      )
      return made[0]?.id as string
    })
    const [tenant] = await withTenant(this.db, tenantId, (tx) =>
      tx.select({ id: schema.tenants.id, name: schema.tenants.name }).from(schema.tenants),
    )
    return tenant as { id: string; name: string }
  }
}
