import {
  type CreateListing,
  type CreateProperty,
  createListingSchema,
  createPropertySchema,
  createUnitSchema,
  type HousekeepingStatus,
  housekeepingSchema,
  idSchema,
  type RateOverrides,
  type Rates,
  rateOverridesSchema,
  ratesSchema,
  type UpdateListing,
  type UpdateProperty,
  type UpdateUnit,
  updateListingSchema,
  updatePropertySchema,
  updateUnitSchema,
} from '@easybook/contracts/schemas'
import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Put } from '@nestjs/common'
import { ZodPipe } from '../common/zod.pipe.js'
import type { Actor } from '../identity/actor.js'
import { CurrentActor, RequirePermission } from '../identity/auth.guard.js'
import { PropertiesService } from './properties.service.js'

const id = new ZodPipe<string>(idSchema)

@Controller('api')
export class PropertiesController {
  constructor(@Inject(PropertiesService) private readonly properties: PropertiesService) {}

  // Every role works with rooms, so every role may see the property they are in.
  @Get('properties')
  @RequirePermission('unit.status')
  list(@CurrentActor() actor: Actor) {
    return this.properties.list(actor)
  }

  @Post('properties')
  @RequirePermission('property.edit')
  create(
    @CurrentActor() actor: Actor,
    @Body(new ZodPipe<CreateProperty>(createPropertySchema)) body: CreateProperty,
  ) {
    return this.properties.create(actor, body)
  }

  @Get('properties/:id')
  @RequirePermission('unit.status')
  detail(@CurrentActor() actor: Actor, @Param('id', id) propertyId: string) {
    return this.properties.detail(actor, propertyId)
  }

  @Patch('properties/:id')
  @RequirePermission('property.edit')
  update(
    @CurrentActor() actor: Actor,
    @Param('id', id) propertyId: string,
    @Body(new ZodPipe<UpdateProperty>(updatePropertySchema)) body: UpdateProperty,
  ) {
    return this.properties.update(actor, propertyId, body)
  }

  @Post('properties/:id/units')
  @RequirePermission('property.edit')
  createUnit(
    @CurrentActor() actor: Actor,
    @Param('id', id) propertyId: string,
    @Body(new ZodPipe(createUnitSchema)) body: { name: string },
  ) {
    return this.properties.createUnit(actor, propertyId, body.name)
  }

  @Patch('units/:id')
  @RequirePermission('property.edit')
  updateUnit(
    @CurrentActor() actor: Actor,
    @Param('id', id) unitId: string,
    @Body(new ZodPipe<UpdateUnit>(updateUnitSchema)) body: UpdateUnit,
  ) {
    return this.properties.updateUnit(actor, unitId, body)
  }

  @Delete('units/:id')
  @RequirePermission('property.edit')
  removeUnit(@CurrentActor() actor: Actor, @Param('id', id) unitId: string) {
    return this.properties.removeUnit(actor, unitId)
  }

  @Patch('units/:id/housekeeping')
  @RequirePermission('unit.status')
  setHousekeeping(
    @CurrentActor() actor: Actor,
    @Param('id', id) unitId: string,
    @Body(new ZodPipe(housekeepingSchema)) body: { status: HousekeepingStatus },
  ) {
    return this.properties.setHousekeeping(actor, unitId, body.status)
  }

  @Post('properties/:id/listings')
  @RequirePermission('property.edit')
  createListing(
    @CurrentActor() actor: Actor,
    @Param('id', id) propertyId: string,
    @Body(new ZodPipe<CreateListing>(createListingSchema)) body: CreateListing,
  ) {
    return this.properties.createListing(actor, propertyId, body)
  }

  @Patch('listings/:id')
  @RequirePermission('property.edit')
  updateListing(
    @CurrentActor() actor: Actor,
    @Param('id', id) listingId: string,
    @Body(new ZodPipe<UpdateListing>(updateListingSchema)) body: UpdateListing,
  ) {
    return this.properties.updateListing(actor, listingId, body)
  }

  @Put('listings/:id/rates')
  @RequirePermission('rates.edit')
  setRates(
    @CurrentActor() actor: Actor,
    @Param('id', id) listingId: string,
    @Body(new ZodPipe<Rates>(ratesSchema)) body: Rates,
  ) {
    return this.properties.setRates(actor, listingId, body)
  }

  @Put('listings/:id/rate-overrides')
  @RequirePermission('rates.edit')
  setRateOverrides(
    @CurrentActor() actor: Actor,
    @Param('id', id) listingId: string,
    @Body(new ZodPipe(rateOverridesSchema)) body: { overrides: RateOverrides },
  ) {
    return this.properties.setRateOverrides(actor, listingId, body.overrides)
  }
}
