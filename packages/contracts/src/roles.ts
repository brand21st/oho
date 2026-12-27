export type Role = 'owner' | 'manager' | 'front_desk' | 'housekeeping'

export type Permission =
  | 'property.edit'
  | 'rates.edit'
  | 'calendar.view'
  | 'booking.manage'
  | 'booking.override'
  | 'unit.block'
  | 'unit.status'
  | 'team.manage'

const PERMISSIONS_BY_ROLE: Record<Role, readonly Permission[]> = {
  owner: [
    'property.edit',
    'rates.edit',
    'calendar.view',
    'booking.manage',
    'booking.override',
    'unit.block',
    'unit.status',
    'team.manage',
  ],
  manager: [
    'property.edit',
    'rates.edit',
    'calendar.view',
    'booking.manage',
    'booking.override',
    'unit.block',
    'unit.status',
  ],
  front_desk: ['calendar.view', 'booking.manage', 'unit.block', 'unit.status'],
  housekeeping: ['unit.status'],
}

export function can(role: Role, permission: Permission): boolean {
  return PERMISSIONS_BY_ROLE[role].includes(permission)
}
