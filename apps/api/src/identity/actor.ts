import { AppError, can, type Permission, type Role } from '@easybook/contracts'

/** A signed-in person acting for one business. */
export interface Actor {
  userId: string
  tenantId: string
  role: Role
  propertyIds: string[] | 'all'
  tokenExpiresAt: Date
}

/** Says "not found", so nobody learns that another property exists. */
export function assertPropertyAccess(actor: Actor, propertyId: string): void {
  if (actor.propertyIds !== 'all' && !actor.propertyIds.includes(propertyId)) throw notFound()
}

export function assertCan(actor: Actor, permission: Permission): void {
  if (!can(actor.role, permission)) {
    throw new AppError('FORBIDDEN', 'Your role does not allow this')
  }
}

export const notFound = () => new AppError('NOT_FOUND', 'Not found')
