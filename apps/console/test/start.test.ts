import type { Business } from '@easybook/contracts/console'
import { expect, test } from 'vitest'
import { menuFor } from '@/lib/menu'
import { startPath } from '@/lib/start'

const business = (ids: string[], nextStep: Business['nextStep'] = null): Business => ({
  id: 'b',
  name: 'B',
  role: 'owner',
  nextStep,
  properties: ids.map((id) => ({ id, name: id, kind: 'hotel' })),
})
const start = (businesses: Business[], last: string | null = null) =>
  startPath({ email: null, name: null, phone: null, businesses }, last)

test('people start in setup, at the last hotel, or at the choice', () => {
  expect(start([])).toBe('/setup')
  expect(start([business(['1'], 'prices')], '1')).toBe('/setup')
  expect(start([business(['1'])])).toBe('/app/1')
  expect(start([business(['1', '2'])], '2')).toBe('/app/2')
  expect(start([business(['1', '2'])], 'gone')).toBeNull()
  expect(start([business([])])).toBeNull()
})

test('the menu holds only what a role may use', () => {
  const names = (role: Business['role']) => menuFor(role).map((item) => item.path)
  expect(names('owner')).toEqual(['rooms', 'photos'])
  expect(names('manager')).toEqual(['rooms', 'photos'])
  expect(names('front_desk')).toEqual([])
  expect(names('housekeeping')).toEqual([])
})
