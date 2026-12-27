import { type Me, type UpdateMe, updateMeSchema } from '@easybook/contracts/console'
import { Body, Controller, Get, Inject, Patch } from '@nestjs/common'
import { ZodPipe } from '../common/zod.pipe.js'
import { CurrentEmail, CurrentUser, SignedIn } from './auth.guard.js'
import { MeService } from './me.service.js'

@Controller('api/me')
export class MeController {
  constructor(@Inject(MeService) private readonly people: MeService) {}

  @Get()
  @SignedIn()
  show(@CurrentUser() userId: string, @CurrentEmail() email: string | null): Promise<Me> {
    return this.people.show(userId, email)
  }

  @Patch()
  @SignedIn()
  update(
    @CurrentUser() userId: string,
    @CurrentEmail() email: string | null,
    @Body(new ZodPipe<UpdateMe>(updateMeSchema)) body: UpdateMe,
  ): Promise<Me> {
    return this.people.update(userId, email, body)
  }
}
