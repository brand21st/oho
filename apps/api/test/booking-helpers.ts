import { randomUUID } from 'node:crypto'
import type { CreateHold } from '@easybook/contracts/schemas'
import { sql } from 'drizzle-orm'
import { HoldService } from '../src/bookings/hold.service.js'
import type { TestApp } from './helpers.js'
import type { TestHotel } from './hotel.js'

let phones = 0
export const guest = (name = 'Asha') => ({
  name,
  phone: `+9198${String(++phones).padStart(8, '0')}`,
})

/** A guest's request for one room, 2 adults. */
export const stay = (
  listingId: string,
  checkIn: string,
  checkOut: string,
  extra: Partial<CreateHold> = {},
): CreateHold => ({
  listingId,
  checkIn,
  checkOut,
  quantity: 1,
  adults: 2,
  children: 0,
  guest: guest(),
  ...extra,
})

export const hold = (
  app: TestApp,
  hotel: TestHotel,
  input: CreateHold,
  key: string = randomUUID(),
) => app.api.get(HoldService).create(hotel.slug, input, key)

/** Every taken room and night, as `room index/night`. */
export async function nightsOf(app: TestApp, hotel: TestHotel, bookingId?: string) {
  const rows = await app.db.owner.execute<{ unit_id: string; night: string }>(sql`
    select unit_id, night::text from unit_nights where property_id = ${hotel.propertyId}
      and (${bookingId ?? null}::uuid is null or booking_id = ${bookingId ?? null}) order by night, unit_id`)
  return rows.map((row) => `${hotel.unitIds.indexOf(row.unit_id)}/${row.night}`)
}

export async function statusOf(app: TestApp, bookingId: string) {
  const rows = await app.db.owner.execute<{ status: string; expires_at: string | null }>(
    sql`select status, expires_at from bookings where id = ${bookingId}`,
  )
  return rows[0]?.status
}

/** Sets a status directly, for tests that start in the middle of a stay's life. */
export async function setStatus(app: TestApp, bookingId: string, status: string) {
  await app.db.owner.execute(
    sql`update bookings set status = ${status}, expires_at = null where id = ${bookingId}`,
  )
}

export const code = (work: Promise<unknown>): Promise<string> =>
  work.then(
    () => 'OK',
    (error: { code?: string }) => error.code ?? String(error),
  )
