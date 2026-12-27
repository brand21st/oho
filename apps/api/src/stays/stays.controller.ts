import {
  AMENITIES,
  MAX_SEARCH_GUESTS,
  PROPERTY_KINDS,
  STAY_CATEGORIES,
  STAY_SORTS,
} from '@easybook/contracts'
import { Controller, Get, Header, HttpCode, Inject, Param, Post, Query, Req } from '@nestjs/common'
import type { FastifyRequest } from 'fastify'
import { z } from 'zod'
import { ZodPipe } from '../common/zod.pipe.js'
import { DemandService } from './demand.service.js'
import type { StayFilters } from './stay-filters.js'
import { type StayDates, type StaySearch, StaysService } from './stays.service.js'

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
/** The dates themselves are checked against today's date in the service. */
const datesSchema = searchSchema
  .pick({ guests: true })
  .extend({ checkIn: z.string().max(10).optional(), checkOut: z.string().max(10).optional() })
const dates = new ZodPipe<StayDates>(datesSchema)
const datedSearchSchema = searchSchema.extend(datesSchema.shape)
const search = new ZodPipe<StaySearch>(datedSearchSchema)

/** `?kind=hotel&kind=resort`: one value arrives as text, several as a list. */
const several = <T extends z.ZodType>(value: T) =>
  z.preprocess(
    (given) => (given === undefined ? [] : Array.isArray(given) ? given : [given]),
    z.array(value).max(40),
  )
const flag = z
  .literal('1')
  .optional()
  .transform((value) => value === '1')
const rupees = z
  .string()
  .regex(/^\d{1,7}$/, 'Must be a whole number of rupees')
  .transform((value) => Number(value) * 100)
  .optional()
const filterSchema = datedSearchSchema.omit({ kind: true, category: true }).extend({
  kind: several(z.enum(PROPERTY_KINDS)),
  city: several(z.string().min(1).max(60)),
  amenity: several(z.enum(AMENITIES)),
  offer: flag,
  trending: flag,
  min: rupees,
  max: rupees,
  sort: z.enum(STAY_SORTS).default('recommended'),
  page: z
    .string()
    .regex(/^[1-9]\d?$/, 'Must be a page number')
    .transform(Number)
    .default(1),
})
type FilterQuery = Omit<StaySearch, 'kind' | 'category'> & StayFilters & { page: number }
const filters = new ZodPipe<FilterQuery>(filterSchema)

/** Only ever hashed, to count each visitor once a day. */
const visitorOf = (request: FastifyRequest) => `${request.ip}/${request.headers['user-agent']}`

@Controller('api/public/stays')
export class StaysController {
  constructor(
    @Inject(StaysService) private readonly stays: StaysService,
    @Inject(DemandService) private readonly demand: DemandService,
  ) {}

  @Get()
  list(@Query(search) query: StaySearch) {
    return this.stays.list(query)
  }

  @Get('prices')
  @Header('cache-control', 'no-store')
  prices(@Query(search) query: StaySearch) {
    return this.stays.prices(query)
  }

  @Get('search')
  results(@Query(filters) query: FilterQuery) {
    return this.stays.results(query, query.page)
  }

  @Get(':slug')
  detail(@Param('slug') slug: string) {
    return this.stays.detail(slug)
  }

  @Get(':slug/similar')
  similar(@Param('slug') slug: string, @Query(dates) query: StayDates) {
    return this.stays.similar(slug, query)
  }

  @Get(':slug/prices')
  @Header('cache-control', 'no-store')
  async roomPrices(
    @Param('slug') slug: string,
    @Query(dates) query: StayDates,
    @Req() request: FastifyRequest,
  ) {
    const rooms = await this.stays.roomPrices(slug, query)
    await this.demand.record(slug, query, rooms, visitorOf(request))
    return rooms
  }

  @Post(':slug/views')
  @HttpCode(204)
  async countView(@Param('slug') slug: string, @Req() request: FastifyRequest) {
    await this.stays.countView(slug, visitorOf(request))
  }
}
