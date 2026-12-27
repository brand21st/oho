import { createHash } from 'node:crypto'
import {
  type AmenityKey,
  AppError,
  type DatedPrice,
  isStaySlug,
  type PhotoSpace,
  type PropertyKind,
  type RoomPrice,
  STAYS_PER_PAGE,
  type StayCard,
  type StayCategory,
  type StayDetail,
  type StayPhoto,
  type StayPrice,
  type StayResults,
  type StaySummary,
  type TonightOffer,
  type UnavailableReason,
} from '@easybook/contracts'
import type { Db } from '@easybook/db'
import { assertBookableStay, daysBetween, indiaToday } from '@easybook/domain'
import { Inject, Injectable } from '@nestjs/common'
import { sql } from 'drizzle-orm'
import { CLOCK, type Clock } from '../common/clock.js'
import { DB } from '../common/database.js'
import { rankSimilar, SIMILAR_STAYS } from './similar-stays.js'
import { countOptions, matches, type StayFilters, sortStays } from './stay-filters.js'
import { StaysCache } from './stays.cache.js'

const LIST_LIMIT = 60 // for the home page; the results page has pages of its own
const CARD_PHOTOS = 5

/** Both dates or neither. Prices and rooms are then those of that stay. */
export interface StayDates {
  guests?: number
  checkIn?: string
  checkOut?: string
}
export interface StaySearch extends StayDates {
  where?: string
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
  amenities: AmenityKey[]
}
/** Postgres bigints arrive as text. */
interface PriceColumns {
  from_paise: string
  offer_paise: string | null
  usual_paise: string | null
}
export interface SearchRow extends CardRow, PriceColumns {
  trending: boolean
  /** In the last 7 days. */
  views: number
  /** With dates, the price columns above hold the nightly price of the stay. */
  dated?: DatedPrice
}
interface TotalColumns extends Record<string, unknown> {
  total_paise: string
  usual_paise: string
}
interface DetailRow extends CardRow {
  description: string
  check_in_time: string
  check_out_time: string
}
interface RoomRow extends Record<string, unknown>, PriceColumns {
  listing_id: string
  name: string
  description: string
  whole_property: boolean
  max_adults: number
  max_children: number
}

@Injectable()
export class StaysService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(StaysCache) private readonly cache: StaysCache,
  ) {}

  async list(search: StaySearch): Promise<StayCard[]> {
    return (await this.search(search)).slice(0, LIST_LIMIT).map(toCard)
  }

  /** The results page: the first `page` pages of stays, and what every filter option would give. */
  async results(
    filters: StayFilters & Omit<StaySearch, 'kind' | 'category'>,
    page: number,
  ): Promise<StayResults> {
    const { where, guests, checkIn, checkOut } = filters
    const rows = await this.search({ where, guests, checkIn, checkOut })
    const found = sortStays(
      rows.filter((row) => matches(row, filters)),
      filters.sort,
    )
    return {
      stays: found.slice(0, page * STAYS_PER_PAGE).map(toCard),
      total: found.length,
      counts: countOptions(rows, filters),
    }
  }

  async prices(search: StaySearch): Promise<StayPrice[]> {
    return (await this.search(search)).map((row) => ({
      slug: row.slug,
      ...(row.dated ? datedPrices(row.dated) : { ...toPrices(row), dated: null }),
    }))
  }

  async detail(slug: string): Promise<StayDetail> {
    if (!isStaySlug(slug)) throw notFound()
    const [row, rooms, spaces] = await Promise.all([
      this.stay(slug),
      this.rooms(slug),
      this.db.execute<PhotoSpace & Record<string, unknown>>(
        sql`select * from public_stay_spaces(${slug})`,
      ),
    ])
    return {
      ...toSummary(row),
      description: row.description,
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
      spaces: [...spaces],
    }
  }

  /** Other stays for the same dates and guests, even when the stay itself does not suit them. */
  async similar(slug: string, search: StayDates): Promise<StayCard[]> {
    if (!isStaySlug(slug)) throw notFound()
    const [viewed, others] = await Promise.all([this.stay(slug), this.search(search)])
    // The page of a real place has no notice about demo data, so it shows none.
    const shown = viewed.is_demo ? others : others.filter((stay) => !stay.is_demo)
    return rankSimilar(viewed, shown).slice(0, SIMILAR_STAYS).map(toCard)
  }

  async roomPrices(slug: string, search: StayDates): Promise<RoomPrice[]> {
    if (!isStaySlug(slug)) throw notFound()
    const stay = this.readDates(search)
    if (stay) return this.datedRoomPrices(slug, stay)
    const rooms = await this.rooms(slug)
    if (rooms.length === 0) throw notFound()
    return rooms.map((room) => ({
      listingId: room.listing_id,
      ...toPrices(room),
      dated: null,
      unavailable: null,
    }))
  }

  private async datedRoomPrices(slug: string, stay: Stay): Promise<RoomPrice[]> {
    const { checkIn, checkOut, guests } = stay
    const now = this.clock.now().toISOString()
    const rooms = await this.db.execute<
      TotalColumns & { listing_id: string; reason: UnavailableReason | null; min_nights: number }
    >(sql`select * from rooms_for_dates(${slug}, ${checkIn}, ${checkOut}, ${guests}, ${now})`)
    if (rooms.length === 0) throw notFound()
    return rooms.map((room) => ({
      listingId: room.listing_id,
      ...datedPrices(toDated(room, stay)),
      unavailable: room.reason && { reason: room.reason, minNights: room.min_nights },
    }))
  }

  private readDates({ checkIn, checkOut, guests = 1 }: StayDates): Stay | null {
    if (checkIn === undefined && checkOut === undefined) return null
    if (checkIn === undefined || checkOut === undefined) {
      throw new AppError('INVALID_STAY', 'Give both check-in and check-out')
    }
    assertBookableStay(checkIn, checkOut, indiaToday(this.clock.now()))
    return { checkIn, checkOut, guests, nights: daysBetween(checkIn, checkOut) }
  }

  /** Counts one look at a stay for each visitor and day. */
  async countView(slug: string, visitor: string): Promise<void> {
    if (!isStaySlug(slug)) return
    const today = indiaToday(this.clock.now())
    const id = createHash('sha256').update(`${today}/${slug}/${visitor}`).digest('base64url')
    if (!(await this.cache.isFirst(`view:${id}`))) return
    await this.db.execute(sql`select count_stay_view(${slug}, ${today})`)
  }

  private async search(search: StaySearch): Promise<SearchRow[]> {
    const { where, guests, kind, category } = search
    const stay = this.readDates(search)
    const place = where?.toLowerCase() || null
    const today = indiaToday(this.clock.now())
    const key = JSON.stringify([today, place, guests ?? 1, kind ?? null, category ?? null])
    const rows = await this.cache.getOrLoad(key, async () => [
      ...(await this.db.execute<SearchRow>(
        sql`select * from public_stays(${today}, ${place}, ${guests ?? 1}, ${kind ?? null}, ${category ?? null})`,
      )),
    ])
    if (stay) return this.freeOn(stay, rows)
    // Saved results can be minutes old, and a suspended place must disappear at once.
    const slugs = sql.param(rows.map((row) => row.slug))
    const open = await this.db.execute<{ slug: string }>(
      sql`select still_public(${slugs}::text[]) as slug`,
    )
    const isOpen = new Set(open.map((row) => row.slug))
    return rows.filter((row) => isOpen.has(row.slug))
  }

  /** The stays with a free room, at the price of those nights. Never saved: rooms sell any minute. */
  private async freeOn(stay: Stay, rows: SearchRow[]): Promise<SearchRow[]> {
    const { checkIn, checkOut, guests } = stay
    const slugs = sql.param(rows.map((row) => row.slug))
    const now = this.clock.now().toISOString()
    const free = await this.db.execute<TotalColumns & { slug: string }>(
      sql`select * from stays_for_dates(${slugs}::text[], ${checkIn}, ${checkOut}, ${guests}, ${now})`,
    )
    const prices = new Map(free.map((row) => [row.slug, toDated(row, stay)]))
    return rows.flatMap((row) => {
      const dated = prices.get(row.slug)
      if (!dated) return []
      const { perNightPaise, usualPerNightPaise } = dated
      return {
        ...row,
        dated,
        from_paise: String(perNightPaise),
        offer_paise: usualPerNightPaise === null ? null : String(perNightPaise),
        usual_paise: usualPerNightPaise === null ? null : String(usualPerNightPaise),
      }
    })
  }

  private async stay(slug: string): Promise<DetailRow> {
    const [row] = await this.db.execute<DetailRow>(sql`select * from public_stay(${slug})`)
    if (!row) throw notFound()
    return row
  }

  private async rooms(slug: string): Promise<RoomRow[]> {
    const today = indiaToday(this.clock.now())
    return [
      ...(await this.db.execute<RoomRow>(sql`select * from public_stay_rooms(${slug}, ${today})`)),
    ]
  }
}

interface Stay {
  checkIn: string
  checkOut: string
  guests: number
  nights: number
}

const notFound = () => new AppError('NOT_FOUND', 'This stay is not available')

function toDated(row: TotalColumns, { nights }: Stay): DatedPrice {
  const total = Number(row.total_paise)
  const usual = Number(row.usual_paise)
  const perNight = (paise: number) => Math.ceil(paise / nights / 100) * 100
  return {
    nights,
    totalPaise: total,
    perNightPaise: perNight(total),
    usualPerNightPaise: total * 100 <= usual * 95 ? perNight(usual) : null,
  }
}

const datedPrices = (dated: DatedPrice) => ({
  fromPaise: dated.perNightPaise,
  tonight: null,
  dated,
})

function toPrices(row: PriceColumns): { fromPaise: number; tonight: TonightOffer | null } {
  return {
    fromPaise: Number(row.from_paise),
    tonight:
      row.offer_paise === null
        ? null
        : { paise: Number(row.offer_paise), usualPaise: Number(row.usual_paise) },
  }
}

function toCard(row: SearchRow): StayCard {
  const stay = toSummary(row)
  return {
    ...stay,
    photos: stay.photos.slice(0, CARD_PHOTOS),
    trending: row.trending,
    hasOffer: row.offer_paise !== null,
  }
}

function toSummary(row: CardRow): StaySummary {
  return {
    slug: row.slug,
    name: row.name,
    kind: row.kind,
    city: row.city,
    state: row.state,
    maxGuests: row.max_guests,
    photos: row.photos,
    isDemo: row.is_demo,
    amenities: row.amenities,
  }
}
