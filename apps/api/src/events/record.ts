import { schema, type Tx } from '@easybook/db'
import type { LocalDate } from '@easybook/domain'

/** What happened, for live screens and follow-up work. Never holds a guest's name or phone. */
export interface ChangeEvent {
  type:
    | 'booking.created'
    | 'booking.changed'
    | 'inventory.changed'
    | 'unit.changed'
    | 'property.changed'
  bookingId?: string
  /** The nights whose free rooms may have changed. `to` is not included. */
  from?: LocalDate
  to?: LocalDate
  /** When an unpaid hold or an unanswered request runs out. */
  expiresAt?: string
}

interface Change {
  tenantId: string
  propertyId: string
  /** Null when EasyBook or a guest did it. */
  actorUserId: string | null
  action: string
  entityType: 'property' | 'unit' | 'listing' | 'booking' | 'unit_block' | 'photo' | 'photo_space'
  entityId: string
  data?: Record<string, unknown>
  event: ChangeEvent
}

/** Saves the history line and the event with the change itself, in one transaction. */
export async function recordChange(tx: Tx, change: Change): Promise<void> {
  const { tenantId, propertyId, event, data = {}, ...who } = change
  const { type, ...payload } = event
  await tx.insert(schema.auditLog).values({ tenantId, ...who, data })
  await tx.insert(schema.outbox).values({ tenantId, propertyId, type, payload })
}
