import { type CreateRooms, createRoomsSchema, datePricesSchema } from '@easybook/contracts/console'
import { idSchema } from '@easybook/contracts/schemas'
import { Body, Controller, Get, Inject, Param, Post, Query } from '@nestjs/common'
import { ZodPipe } from '../common/zod.pipe.js'
import type { Actor } from '../identity/actor.js'
import { CurrentActor, RequirePermission } from '../identity/auth.guard.js'
import { RoomsService } from './rooms.service.js'

const id = new ZodPipe<string>(idSchema)

@Controller('api')
export class RoomsController {
  constructor(@Inject(RoomsService) private readonly rooms: RoomsService) {}

  @Post('properties/:id/room-types')
  @RequirePermission('property.edit')
  create(
    @CurrentActor() actor: Actor,
    @Param('id', id) propertyId: string,
    @Body(new ZodPipe<CreateRooms>(createRoomsSchema)) body: CreateRooms,
  ) {
    return this.rooms.createRooms(actor, propertyId, body)
  }

  @Get('properties/:id/housekeeping')
  @RequirePermission('unit.status')
  housekeeping(@CurrentActor() actor: Actor, @Param('id', id) propertyId: string) {
    return this.rooms.housekeeping(actor, propertyId)
  }

  @Get('listings/:id/rate-overrides')
  @RequirePermission('rates.edit')
  datePrices(
    @CurrentActor() actor: Actor,
    @Param('id', id) listingId: string,
    @Query(new ZodPipe(datePricesSchema)) range: { from: string; to: string },
  ) {
    return this.rooms.datePrices(actor, listingId, range)
  }
}
