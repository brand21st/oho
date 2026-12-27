import { expect, test } from 'vitest'
import { quoteStay, type RatePlan, type StayRequest, type TaxSlab } from '../src/index.js'

const plan: RatePlan = {
  basePaise: 250000,
  weekendPaise: 300000,
  weekendDays: [5, 6],
  includedAdults: 2,
  maxAdults: 3,
  maxChildren: 1,
  extraAdultPaise: 50000,
  extraChildPaise: 20000,
  minNights: 1,
  overrides: {},
}
// Made-up rates. Real ones never appear in code.
const slabs: TaxSlab[] = [
  { fromPaise: 0, toPaise: 299999, rateBps: 1000, effectiveFrom: '2020-01-01' },
  { fromPaise: 300000, toPaise: null, rateBps: 2000, effectiveFrom: '2020-01-01' },
]
const none = { registered: false, slabs: [] }
const taxed = { registered: true, slabs }
const thursday: StayRequest = {
  checkIn: '2027-01-07',
  checkOut: '2027-01-08',
  quantity: 1,
  adults: 2,
  children: 0,
}
const thuToSat = { ...thursday, checkOut: '2027-01-09' }

test('weekday and weekend nights, without GST registration', () => {
  expect(quoteStay(plan, thuToSat, none)).toEqual({
    nights: [
      { night: '2027-01-07', amountPaise: 250000, taxPaise: 0 },
      { night: '2027-01-08', amountPaise: 300000, taxPaise: 0 },
    ],
    subtotalPaise: 550000,
    taxPaise: 0,
    totalPaise: 550000,
  })
})

test('each night uses the slab of its own price', () => {
  const quote = quoteStay(plan, thuToSat, taxed)
  expect(quote.nights.map((n) => n.taxPaise)).toEqual([25000, 60000])
  expect(quote).toMatchObject({ taxPaise: 85000, totalPaise: 635000 })
})

test('a date price wins over the weekend price', () => {
  const quote = quoteStay({ ...plan, overrides: { '2027-01-08': 400000 } }, thuToSat, none)
  expect(quote.nights.map((n) => n.amountPaise)).toEqual([250000, 400000])
})

test('no weekend price means the base price', () => {
  expect(quoteStay({ ...plan, weekendPaise: null }, thuToSat, none).totalPaise).toBe(500000)
})

test('an extra adult counts towards the slab', () => {
  expect(quoteStay(plan, { ...thursday, adults: 3 }, taxed).nights).toEqual([
    { night: '2027-01-07', amountPaise: 300000, taxPaise: 60000 },
  ])
})

test('children are charged per child and night', () => {
  expect(quoteStay(plan, { ...thuToSat, children: 1 }, none).totalPaise).toBe(590000)
})

test('several rooms share the included adults and choose the slab per room', () => {
  expect(quoteStay(plan, { ...thursday, quantity: 2, adults: 4 }, taxed).nights).toEqual([
    { night: '2027-01-07', amountPaise: 500000, taxPaise: 50000 },
  ])
  expect(quoteStay(plan, { ...thursday, quantity: 2, adults: 5 }, none).totalPaise).toBe(550000)
})

test.each([
  [333, 33],
  [335, 34],
])('tax on %i paise rounds half up to %i', (basePaise, taxPaise) => {
  expect(quoteStay({ ...plan, basePaise }, thursday, taxed).taxPaise).toBe(taxPaise)
})

test('a staff price replaces the whole price of each room, extras included', () => {
  const stay = { ...thuToSat, quantity: 2, adults: 6, children: 2 }
  const quote = quoteStay(plan, stay, none, { nightlyOverridePaise: 100000 })
  expect(quote.nights.map((n) => n.amountPaise)).toEqual([200000, 200000])
})

test('too many adults or children', () => {
  const full = { ...thursday, quantity: 2, adults: 6, children: 2 }
  expect(() => quoteStay(plan, full, none)).not.toThrow()
  for (const extra of [{ adults: 7 }, { children: 3 }]) {
    expect(() => quoteStay(plan, { ...full, ...extra }, none)).toThrow(
      expect.objectContaining({ code: 'TOO_MANY_GUESTS' }),
    )
  }
})

test('minimum nights, unless staff ignore them', () => {
  const long = { ...plan, minNights: 2 }
  expect(() => quoteStay(long, thursday, none)).toThrow(
    expect.objectContaining({ code: 'INVALID_STAY' }),
  )
  expect(quoteStay(long, thursday, none, { ignoreMinNights: true }).totalPaise).toBe(250000)
})

test('a registered property needs a slab for every night', () => {
  const later = slabs.map((slab) => ({ ...slab, effectiveFrom: '2027-01-08' }))
  expect(() => quoteStay(plan, thuToSat, { registered: true, slabs: later })).toThrow(
    expect.objectContaining({ code: 'TAX_NOT_CONFIGURED' }),
  )
})

test('each night uses the latest slabs in force, never older ones for a gap', () => {
  const next: TaxSlab = { fromPaise: 0, toPaise: 299999, rateBps: 500, effectiveFrom: '2027-01-08' }
  const flat = { ...plan, weekendPaise: null }
  const quote = quoteStay(flat, thuToSat, { registered: true, slabs: [next, ...slabs] })
  expect(quote.nights.map((n) => n.taxPaise)).toEqual([25000, 12500])
  expect(() => quoteStay(plan, thuToSat, { registered: true, slabs: [next, ...slabs] })).toThrow(
    expect.objectContaining({ code: 'TAX_NOT_CONFIGURED' }),
  )
})
