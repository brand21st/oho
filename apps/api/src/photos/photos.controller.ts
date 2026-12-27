import {
  type Arrangement,
  arrangementSchema,
  type CreateSpace,
  createSpaceSchema,
  describePhotoSchema,
  type UpdateSpace,
  type Upload,
  updateSpaceSchema,
  uploadSchema,
} from '@easybook/contracts/photos'
import { idSchema } from '@easybook/contracts/schemas'
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
} from '@nestjs/common'
import { ZodPipe } from '../common/zod.pipe.js'
import type { Actor } from '../identity/actor.js'
import { CurrentActor, RequirePermission } from '../identity/auth.guard.js'
import { PhotosService } from './photos.service.js'

const id = new ZodPipe<string>(idSchema)

@Controller('api')
export class PhotosController {
  constructor(@Inject(PhotosService) private readonly photos: PhotosService) {}

  @Get('properties/:id/photos')
  @RequirePermission('property.edit')
  board(@CurrentActor() actor: Actor, @Param('id', id) propertyId: string) {
    return this.photos.board(actor, propertyId)
  }

  @Post('properties/:id/photos')
  @RequirePermission('property.edit')
  upload(
    @CurrentActor() actor: Actor,
    @Param('id', id) propertyId: string,
    @Body(new ZodPipe<Upload>(uploadSchema)) body: Upload,
  ) {
    return this.photos.upload(actor, propertyId, body)
  }

  @Post('photos/:id/finish')
  @HttpCode(200)
  @RequirePermission('property.edit')
  finish(@CurrentActor() actor: Actor, @Param('id', id) photoId: string) {
    return this.photos.finish(actor, photoId)
  }

  @Patch('photos/:id')
  @RequirePermission('property.edit')
  describe(
    @CurrentActor() actor: Actor,
    @Param('id', id) photoId: string,
    @Body(new ZodPipe(describePhotoSchema)) body: { description: string },
  ) {
    return this.photos.describe(actor, photoId, body.description)
  }

  @Delete('photos/:id')
  @HttpCode(204)
  @RequirePermission('property.edit')
  remove(@CurrentActor() actor: Actor, @Param('id', id) photoId: string) {
    return this.photos.remove(actor, photoId)
  }

  @Post('properties/:id/photo-spaces')
  @RequirePermission('property.edit')
  createSpace(
    @CurrentActor() actor: Actor,
    @Param('id', id) propertyId: string,
    @Body(new ZodPipe<CreateSpace>(createSpaceSchema)) body: CreateSpace,
  ) {
    return this.photos.createSpace(actor, propertyId, body)
  }

  @Patch('photo-spaces/:id')
  @RequirePermission('property.edit')
  updateSpace(
    @CurrentActor() actor: Actor,
    @Param('id', id) spaceId: string,
    @Body(new ZodPipe<UpdateSpace>(updateSpaceSchema)) body: UpdateSpace,
  ) {
    return this.photos.updateSpace(actor, spaceId, body)
  }

  @Delete('photo-spaces/:id')
  @HttpCode(204)
  @RequirePermission('property.edit')
  removeSpace(@CurrentActor() actor: Actor, @Param('id', id) spaceId: string) {
    return this.photos.removeSpace(actor, spaceId)
  }

  @Put('properties/:id/photo-order')
  @RequirePermission('property.edit')
  arrange(
    @CurrentActor() actor: Actor,
    @Param('id', id) propertyId: string,
    @Body(new ZodPipe<Arrangement>(arrangementSchema)) body: Arrangement,
  ) {
    return this.photos.arrange(actor, propertyId, body)
  }
}
