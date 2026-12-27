import { idSchema } from '@easybook/contracts/schemas'
import { Controller, Inject, Param, Post } from '@nestjs/common'
import { ZodPipe } from '../common/zod.pipe.js'
import type { Actor } from '../identity/actor.js'
import { CurrentActor, RequirePermission } from '../identity/auth.guard.js'
import { LifecycleService } from './lifecycle.service.js'

const id = new ZodPipe<string>(idSchema)

@Controller('api')
export class StaffBookingsController {
  constructor(@Inject(LifecycleService) private readonly lifecycle: LifecycleService) {}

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
