import { AppError } from '@easybook/contracts'
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common'
import type { FastifyReply } from 'fastify'
import { describeError } from './describe-error.js'

/** Every error leaves the API as `{ error: { code, message, details? } }`. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors')

  catch(error: unknown, host: ArgumentsHost) {
    const known = this.toAppError(error)
    const { code, message, details, status } = known
    host.switchToHttp().getResponse<FastifyReply>().status(status).send({
      error: { code, message, details },
    })
  }

  private toAppError(error: unknown): AppError {
    if (error instanceof AppError) return error
    const status =
      error instanceof HttpException
        ? error.getStatus()
        : (error as { statusCode?: number } | null)?.statusCode
    if (status === 404) return new AppError('NOT_FOUND', 'Not found')
    if (status && status >= 400 && status < 500) {
      return new AppError('VALIDATION_FAILED', 'The request could not be read')
    }
    this.logger.error(describeError(error))
    return new AppError('INTERNAL', 'Something went wrong')
  }
}
