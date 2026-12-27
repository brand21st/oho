import {
  type AvailabilityQuery,
  availabilitySchema,
  type CreateHold,
  createHoldSchema,
  idempotencyKeySchema,
} from '@easybook/contracts/schemas'
import { Body, Controller, Get, Header, Headers, Inject, Param, Post, Query } from '@nestjs/common'
import { AvailabilityService } from '../availability/availability.service.js'
import { LimitPerMinute } from '../common/rate-limit.js'
import { ZodPipe } from '../common/zod.pipe.js'
import { HoldService } from './hold.service.js'
import { LifecycleService } from './lifecycle.service.js'

/** What a visitor can do without signing in. Nothing here can confirm a booking. */
@Controller('api/public')
export class PublicBookingsController {
  constructor(
    @Inject(AvailabilityService) private readonly availability: AvailabilityService,
    @Inject(HoldService) private readonly holds: HoldService,
    @Inject(LifecycleService) private readonly lifecycle: LifecycleService,
  ) {}

  @Get('properties/:slug')
  @Header('cache-control', 'no-store')
  property(@Param('slug') slug: string) {
    return this.availability.property(slug)
  }

  @Get('properties/:slug/availability')
  @LimitPerMinute(120)
  @Header('cache-control', 'no-store')
  search(
    @Param('slug') slug: string,
    @Query(new ZodPipe<AvailabilityQuery>(availabilitySchema)) stay: AvailabilityQuery,
  ) {
    return this.availability.search(slug, stay)
  }

  @Post('properties/:slug/bookings')
  @LimitPerMinute(10)
  @Header('cache-control', 'no-store')
  create(
    @Param('slug') slug: string,
    @Body(new ZodPipe<CreateHold>(createHoldSchema)) body: CreateHold,
    @Headers('idempotency-key') key: unknown,
  ) {
    return this.holds.create(slug, body, new ZodPipe(idempotencyKeySchema).transform(key))
  }

  @Get('bookings/:token')
  @Header('cache-control', 'no-store')
  booking(@Param('token') token: string) {
    return this.holds.byToken(token)
  }

  /** Nothing is paid through EasyBook yet. Part 4 passes the recorded payments. */
  @Post('bookings/:token/cancel')
  @Header('cache-control', 'no-store')
  async cancel(@Param('token') token: string) {
    const { booking, refundPaise } = await this.lifecycle.cancelByGuest(token, 0)
    return { status: booking.status, refundPaise }
  }
}
