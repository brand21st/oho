import { MAX_SEARCH_GUESTS, PROPERTY_KINDS, STAY_CATEGORIES } from '@easybook/contracts'
import { Controller, Get, Header, Inject, Param, Query } from '@nestjs/common'
import { z } from 'zod'
import { ZodPipe } from '../common/zod.pipe.js'
import { type StaySearch, StaysService } from './stays.service.js'

const searchSchema = z.strictObject({
  where: z
    .string()
    .trim()
    .max(60)
    .refine((text) => !text.includes('\0'), 'Contains an unusable character')
    .optional(),
  guests: z
    .string()
    .regex(/^\d{1,3}$/, 'Must be a whole number')
    .transform(Number)
    .pipe(z.number().min(1).max(MAX_SEARCH_GUESTS))
    .optional(),
  kind: z.enum(PROPERTY_KINDS).optional(),
  category: z.enum(STAY_CATEGORIES).optional(),
})
const search = new ZodPipe<StaySearch>(searchSchema)

@Controller('api/public/stays')
export class StaysController {
  constructor(@Inject(StaysService) private readonly stays: StaysService) {}

  @Get()
  list(@Query(search) query: StaySearch) {
    return this.stays.list(query)
  }

  @Get('prices')
  @Header('cache-control', 'no-store')
  prices(@Query(search) query: StaySearch) {
    return this.stays.prices(query)
  }

  @Get(':slug')
  detail(@Param('slug') slug: string) {
    return this.stays.detail(slug)
  }

  @Get(':slug/prices')
  @Header('cache-control', 'no-store')
  roomPrices(@Param('slug') slug: string) {
    return this.stays.roomPrices(slug)
  }
}
