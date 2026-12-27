import { AppError, type Role } from '@easybook/contracts'
import type { Business, Me, SetupStep, UpdateMe } from '@easybook/contracts/console'
import { type Db, schema, type Tx, withTenant } from '@easybook/db'
import { Inject, Injectable } from '@nestjs/common'
import { asc, eq, inArray, sql } from 'drizzle-orm'
import { DB } from '../common/database.js'

const { properties, memberProperties, listings, ratePlans } = schema

type Membership = {
  tenant_id: string
  tenant_name: string
  member_id: string
  role: Role
  all_properties: boolean
  name: string | null
  phone_e164: string | null
}

@Injectable()
export class MeService {
  constructor(@Inject(DB) private readonly db: Db) {}

  async show(userId: string, email: string | null): Promise<Me> {
    const rows = await this.memberships(userId)
    const businesses: Business[] = []
    for (const row of rows) businesses.push(await this.business(row))
    return {
      email,
      name: rows.find((row) => row.name)?.name ?? null,
      phone: rows.find((row) => row.phone_e164)?.phone_e164 ?? null,
      businesses,
    }
  }

  async update(userId: string, email: string | null, { name, phone }: UpdateMe): Promise<Me> {
    if (!phone) {
      const rows = await this.memberships(userId)
      const isOwner = rows.some((row) => row.role === 'owner')
      if (isOwner && !rows.some((row) => row.phone_e164)) {
        throw new AppError('VALIDATION_FAILED', 'Check the highlighted values', [
          { field: 'phone', message: 'Add your mobile number' },
        ])
      }
    }
    await this.db.execute(sql`select save_contact(${userId}, ${name}, ${phone ?? null}, ${email})`)
    return this.show(userId, email)
  }

  private async memberships(userId: string): Promise<Membership[]> {
    return [...(await this.db.execute<Membership>(sql`select * from my_businesses(${userId})`))]
  }

  private business(member: Membership): Promise<Business> {
    const { tenant_id: id, tenant_name: name, role } = member
    return withTenant(this.db, id, async (tx) => {
      const seesAll = member.all_properties || role === 'owner'
      const mine = tx
        .select({ id: memberProperties.propertyId })
        .from(memberProperties)
        .where(eq(memberProperties.memberId, member.member_id))
      const rows = await tx
        .select()
        .from(properties)
        .where(seesAll ? undefined : inArray(properties.id, mine))
        .orderBy(asc(properties.createdAt), asc(properties.id))
      return {
        id,
        name,
        role,
        nextStep: role === 'owner' ? await this.nextStep(tx, member, rows[0]) : null,
        properties: rows.map((row) => ({ id: row.id, name: row.name, kind: row.kind })),
      }
    })
  }

  /** Worked out from what is saved, so there is no "setup finished" mark that could be wrong. */
  private async nextStep(
    tx: Tx,
    owner: Membership,
    property: typeof properties.$inferSelect | undefined,
  ): Promise<SetupStep | null> {
    if (!owner.name || !owner.phone_e164) return 'contact'
    if (!property) return 'property'
    if (!property.address || !property.pinCode || !property.phoneE164) return 'property_contact'
    // Switched-off room types count: a hotel that is closed for a season is not unfinished.
    const types = await tx
      .select({ price: ratePlans.basePaise })
      .from(listings)
      .leftJoin(ratePlans, eq(ratePlans.listingId, listings.id))
      .where(eq(listings.propertyId, property.id))
    if (types.length === 0) return 'rooms'
    return types.some((type) => type.price !== null) ? null : 'prices'
  }
}
