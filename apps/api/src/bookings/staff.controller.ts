import {
  type ChangeBooking,
  type CreateBlock,
  type CreateStaffBooking,
  calendarSchema,
  changeBookingSchema,
  createBlockSchema,
  createStaffBookingSchema,
  idempotencyKeySchema,
  idSchema,
  type PreviewChange,
  previewChangeSchema,
} from '@easybook/contracts/schemas'
import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
} from '@nestjs/common'
import type { NightRange } from '../availability/inventory.repo.js'
import { ZodPipe } from '../common/zod.pipe.js'
import type { Actor } from '../identity/actor.js'
import { CurrentActor, RequirePermission } from '../identity/auth.guard.js'
import { LifecycleService } from './lifecycle.service.js'
import { StaffBookingsService } from './staff-bookings.service.js'

const id = new ZodPipe<string>(idSchema)

@Controller('api')
export class StaffBookingsController {
  constructor(
    @Inject(LifecycleService) private readonly lifecycle: LifecycleService,
    @Inject(StaffBookingsService) private readonly desk: StaffBookingsService,
  ) {}

  @Get('properties/:id/calendar')
  @RequirePermission('calendar.view')
  calendar(
    @CurrentActor() actor: Actor,
    @Param('id', id) propertyId: string,
    @Query(new ZodPipe<NightRange>(calendarSchema)) range: NightRange,
  ) {
    return this.desk.calendar(actor, propertyId, range)
  }

  @Post('properties/:id/bookings')
  @RequirePermission('booking.manage')
  create(
    @CurrentActor() actor: Actor,
    @Param('id', id) propertyId: string,
    @Body(new ZodPipe<CreateStaffBooking>(createStaffBookingSchema)) body: CreateStaffBooking,
    @Headers('idempotency-key') key: unknown,
  ) {
    const chosen = key === undefined ? undefined : new ZodPipe(idempotencyKeySchema).transform(key)
    return this.desk.create(actor, propertyId, body, chosen)
  }

  @Post('bookings/:id/change/preview')
  @HttpCode(200)
  @RequirePermission('booking.manage')
  previewChange(
    @CurrentActor() actor: Actor,
    @Param('id', id) bookingId: string,
    @Body(new ZodPipe<PreviewChange>(previewChangeSchema)) body: PreviewChange,
  ) {
    return this.desk.previewChange(actor, bookingId, body)
  }

  @Post('bookings/:id/change')
  @RequirePermission('booking.manage')
  change(
    @CurrentActor() actor: Actor,
    @Param('id', id) bookingId: string,
    @Body(new ZodPipe<ChangeBooking>(changeBookingSchema)) body: ChangeBooking,
  ) {
    return this.desk.change(actor, bookingId, body)
  }

  @Post('properties/:id/blocks')
  @RequirePermission('unit.block')
  block(
    @CurrentActor() actor: Actor,
    @Param('id', id) propertyId: string,
    @Body(new ZodPipe<CreateBlock>(createBlockSchema)) body: CreateBlock,
  ) {
    return this.desk.block(actor, propertyId, body)
  }

  @Delete('blocks/:id')
  @RequirePermission('unit.block')
  unblock(@CurrentActor() actor: Actor, @Param('id', id) blockId: string) {
    return this.desk.unblock(actor, blockId)
  }

  @Post('bookings/:id/approve')
  @RequirePermission('booking.manage')
  approve(@CurrentActor() actor: Actor, @Param('id', id) bookingId: string) {
    return this.lifecycle.approve(actor, bookingId)
  }

  @Post('bookings/:id/decline')
  @RequirePermission('booking.manage')
  decline(@CurrentActor() actor: Actor, @Param('id', id) bookingId: string) {
    return this.lifecycle.decline(actor, bookingId)
  }

  /** Nothing is paid through EasyBook yet. Part 4 passes the recorded payments. */
  @Post('bookings/:id/cancel')
  @RequirePermission('booking.manage')
  cancel(@CurrentActor() actor: Actor, @Param('id', id) bookingId: string) {
    return this.lifecycle.cancelByStaff(actor, bookingId, 0)
  }

  @Post('bookings/:id/check-in')
  @RequirePermission('booking.manage')
  checkIn(@CurrentActor() actor: Actor, @Param('id', id) bookingId: string) {
    return this.lifecycle.checkIn(actor, bookingId)
  }

  @Post('bookings/:id/check-out')
  @RequirePermission('booking.manage')
  checkOut(@CurrentActor() actor: Actor, @Param('id', id) bookingId: string) {
    return this.lifecycle.checkOut(actor, bookingId)
  }

  @Post('bookings/:id/no-show')
  @RequirePermission('booking.manage')
  noShow(@CurrentActor() actor: Actor, @Param('id', id) bookingId: string) {
    return this.lifecycle.noShow(actor, bookingId)
  }
}
