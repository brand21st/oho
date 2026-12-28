import { devSignInSchema } from '@easybook/contracts/console'
import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common'
import { CLOCK, type Clock } from '../common/clock.js'
import { ZodPipe } from '../common/zod.pipe.js'
import { DevSignIn } from './dev-sign-in.js'

@Controller('api/dev')
export class DevSignInController {
  constructor(
    @Inject(DevSignIn) private readonly dev: DevSignIn,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  @Post('sign-in')
  @HttpCode(200)
  signIn(@Body(new ZodPipe(devSignInSchema)) { email }: { email: string }) {
    return this.dev.sign(email, this.clock.now())
  }
}
