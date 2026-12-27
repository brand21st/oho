import { idSchema } from '@easybook/contracts/schemas'
import { type Db, schema, withTenant } from '@easybook/db'
import { Controller, Get, Inject, Param, Res } from '@nestjs/common'
import { eq } from 'drizzle-orm'
import type { FastifyReply } from 'fastify'
import { AvailabilityService } from '../availability/availability.service.js'
import { HoldService } from '../bookings/hold.service.js'
import { propertyOf } from '../bookings/lifecycle.service.js'
import { DB } from '../common/database.js'
import { LimitPerMinute } from '../common/rate-limit.js'
import { ZodPipe } from '../common/zod.pipe.js'
import { type Actor, assertPropertyAccess, notFound } from '../identity/actor.js'
import { CurrentActor, RequirePermission } from '../identity/auth.guard.js'
import { EventStreams } from './event-streams.js'

@Controller('api')
export class EventsController {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(EventStreams) private readonly streams: EventStreams,
    @Inject(AvailabilityService) private readonly availability: AvailabilityService,
    @Inject(HoldService) private readonly holds: HoldService,
  ) {}

  @Get('properties/:id/events')
  @RequirePermission('calendar.view')
  async staff(
    @CurrentActor() actor: Actor,
    @Param('id', new ZodPipe<string>(idSchema)) propertyId: string,
    @Res() reply: FastifyReply,
  ) {
    assertPropertyAccess(actor, propertyId)
    const { properties } = schema
    const found = await withTenant(this.db, actor.tenantId, (tx) =>
      tx.select({ id: properties.id }).from(properties).where(eq(properties.id, propertyId)),
    )
    if (found.length === 0) throw notFound()
    const until = actor.tokenExpiresAt
    await this.streams.start(reply, { propertyId, until, view: (event) => event })
  }

  /** Says which nights to look at again, and nothing about who booked them. */
  @Get('public/properties/:slug/events')
  @LimitPerMinute(60)
  async visitors(@Param('slug') slug: string, @Res() reply: FastifyReply) {
    const propertyId = await this.availability.published(slug, async (_, { id }) => id)
    await this.streams.start(reply, {
      propertyId,
      view: ({ id, from, to }) =>
        from && to ? { id, type: 'inventory.changed', from, to } : undefined,
    })
  }

  @Get('public/bookings/:token/events')
  @LimitPerMinute(60)
  async guest(@Param('token') token: string, @Res() reply: FastifyReply) {
    const { tenantId, bookingId } = await this.holds.resolveToken(token)
    const propertyId = await withTenant(this.db, tenantId, (tx) => propertyOf(tx, bookingId))
    await this.streams.start(reply, {
      propertyId,
      view: ({ id, type, bookingId: changed }) =>
        changed === bookingId ? { id, type } : undefined,
    })
  }
}
