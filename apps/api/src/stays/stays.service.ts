import {
  type AmenityKey,
  AppError,
  isStaySlug,
  type PropertyKind,
  type RoomPrice,
  type StayCard,
  type StayCategory,
  type StayDetail,
  type StayPhoto,
  type StayPrice,
} from '@easybook/contracts'
import type { Db } from '@easybook/db'
import { indiaToday } from '@easybook/domain'
import { Inject, Injectable } from '@nestjs/common'
import { sql } from 'drizzle-orm'
import { CLOCK, type Clock } from '../common/clock.js'
import { DB } from '../common/database.js'
import { StaysCache } from './stays.cache.js'

export interface StaySearch {
  where?: string
  guests?: number
  kind?: PropertyKind
  category?: StayCategory
}

interface CardRow extends Record<string, unknown> {
  slug: string
  name: string
  kind: PropertyKind
  city: string
  state: string
  is_demo: boolean
  max_guests: number
  photos: StayPhoto[]
}
interface SearchRow extends CardRow {
  from_paise: string // Postgres bigint
}
interface DetailRow extends CardRow {
  description: string
  amenities: AmenityKey[]
  check_in_time: string
  check_out_time: string
}
interface RoomRow extends Record<string, unknown> {
  listing_id: string
  name: string
  description: string
  whole_property: boolean
  max_adults: number
  max_children: number
  from_paise: string
}

@Injectable()
export class StaysService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(StaysCache) private readonly cache: StaysCache,
  ) {}

  async list(search: StaySearch): Promise<StayCard[]> {
    return (await this.search(search)).map(toCard)
  }

  async prices(search: StaySearch): Promise<StayPrice[]> {
    return (await this.search(search)).map((row) => ({
      slug: row.slug,
      fromPaise: Number(row.from_paise),
    }))
  }

  async detail(slug: string): Promise<StayDetail> {
    if (!isStaySlug(slug)) throw notFound()
    const [rows, rooms] = await Promise.all([
      this.db.execute<DetailRow>(sql`select * from public_stay(${slug})`),
      this.rooms(slug),
    ])
    const row = rows[0]
    if (!row) throw notFound()
    return {
      ...toCard(row),
      description: row.description,
      amenities: row.amenities,
      checkInTime: row.check_in_time,
      checkOutTime: row.check_out_time,
      rooms: rooms.map((room) => ({
        listingId: room.listing_id,
        name: room.name,
        description: room.description,
        wholeProperty: room.whole_property,
        maxAdults: room.max_adults,
        maxChildren: room.max_children,
      })),
    }
  }

  async roomPrices(slug: string): Promise<RoomPrice[]> {
    if (!isStaySlug(slug)) throw notFound()
    const rooms = await this.rooms(slug)
    if (rooms.length === 0) throw notFound()
    return rooms.map((room) => ({
      listingId: room.listing_id,
      fromPaise: Number(room.from_paise),
    }))
  }

  private async search({ where, guests, kind, category }: StaySearch): Promise<SearchRow[]> {
    const place = where?.toLowerCase() || null
    const key = JSON.stringify([place, guests ?? 1, kind ?? null, category ?? null])
    const rows = await this.cache.getOrLoad(key, async () => [
      ...(await this.db.execute<SearchRow>(
        sql`select * from public_stays(${place}, ${guests ?? 1}, ${kind ?? null}, ${category ?? null})`,
      )),
    ])
    // Saved results can be minutes old, and a suspended place must disappear at once.
    const slugs = sql.param(rows.map((row) => row.slug))
    const open = await this.db.execute<{ slug: string }>(
      sql`select still_public(${slugs}::text[]) as slug`,
    )
    const isOpen = new Set(open.map((row) => row.slug))
    return rows.filter((row) => isOpen.has(row.slug))
  }

  private async rooms(slug: string): Promise<RoomRow[]> {
    const today = indiaToday(this.clock.now())
    return [
      ...(await this.db.execute<RoomRow>(sql`select * from public_stay_rooms(${slug}, ${today})`)),
    ]
  }
}

const notFound = () => new AppError('NOT_FOUND', 'This stay is not available')

function toCard(row: CardRow): StayCard {
  return {
    slug: row.slug,
    name: row.name,
    kind: row.kind,
    city: row.city,
    state: row.state,
    maxGuests: row.max_guests,
    photos: row.photos,
    isDemo: row.is_demo,
  }
}
