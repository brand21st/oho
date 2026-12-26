import { expect, test } from 'vitest'
import { can, type Permission, type Role } from '../src/index.js'

test('roles', () => {
  expect(can('front_desk', 'booking.manage')).toBe(true)
  expect(can('front_desk', 'booking.override')).toBe(false)
  expect(can('manager', 'team.manage')).toBe(false)
  expect(can('housekeeping', 'unit.status')).toBe(true)
  expect(can('housekeeping', 'calendar.view')).toBe(false)
})

const allPermissions: Permission[] = [
  'property.edit',
  'rates.edit',
  'calendar.view',
  'booking.manage',
  'booking.override',
  'unit.block',
  'unit.status',
  'team.manage',
]

test.each<[Role, Permission[]]>([
  ['owner', allPermissions],
  ['manager', allPermissions.filter((permission) => permission !== 'team.manage')],
  ['front_desk', ['calendar.view', 'booking.manage', 'unit.block', 'unit.status']],
  ['housekeeping', ['unit.status']],
])('%s has exactly its own permissions', (role, expected) => {
  expect(allPermissions.filter((permission) => can(role, permission))).toEqual(expected)
})
