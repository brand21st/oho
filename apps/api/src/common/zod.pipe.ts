import { AppError } from '@easybook/contracts'
import type { PipeTransform } from '@nestjs/common'
import type { ZodType } from 'zod'

export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value)
    if (result.success) return result.data
    const details = result.error.issues.map(({ path, message }) => ({
      field: path.join('.'),
      message,
    }))
    throw new AppError('VALIDATION_FAILED', 'Check the highlighted values', details)
  }
}
