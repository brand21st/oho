import { AppError } from '@easybook/contracts'
import { schema, type Tx } from '@easybook/db'
import type { RatePlan, TaxSlab } from '@easybook/domain'
import { Injectable } from '@nestjs/common'
import { and, eq, gte, inArray, lt } from 'drizzle-orm'
import type { NightRange } from './inventory.repo.js'

const { ratePlans, rateOverrides, taxSlabs } = schema

/** Reads what `quoteStay` needs. */
@Injectable()
export class PricingRepo {
  async plans(tx: Tx, listingIds: string[], range: NightRange): Promise<Map<string, RatePlan>> {
    if (listingIds.length === 0) return new Map()
    const rows = await tx.select().from(ratePlans).where(inArray(ratePlans.listingId, listingIds))
    const overrides = await tx
      .select()
      .from(rateOverrides)
      .where(
        and(
          inArray(rateOverrides.listingId, listingIds),
          gte(rateOverrides.night, range.from),
          lt(rateOverrides.night, range.to),
        ),
      )
    return new Map(
      rows.map((row) => {
        const own = overrides.filter((item) => item.listingId === row.listingId)
        const byNight = Object.fromEntries(own.map((item) => [item.night, item.amountPaise]))
        return [row.listingId, { ...row, overrides: byNight }]
      }),
    )
  }

  async plan(tx: Tx, listingId: string, range: NightRange): Promise<RatePlan> {
    const plan = (await this.plans(tx, [listingId], range)).get(listingId)
    if (!plan) throw new AppError('NOT_FOUND', 'This room type has no prices yet')
    return plan
  }

  async tax(tx: Tx, registered: boolean): Promise<{ registered: boolean; slabs: TaxSlab[] }> {
    return { registered, slabs: registered ? await tx.select().from(taxSlabs) : [] }
  }

  async isActive(tx: Tx, propertyId: string, listingId: string): Promise<boolean> {
    const { listings } = schema
    const rows = await tx
      .select({ id: listings.id })
      .from(listings)
      .where(
        and(
          eq(listings.id, listingId),
          eq(listings.propertyId, propertyId),
          eq(listings.active, true),
        ),
      )
    return rows.length > 0
  }
}
