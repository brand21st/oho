import { expect, test } from 'vitest'
import { type AllocationInput, allocate, type MovableStay } from '../src/index.js'

const nights = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `2027-01-${String(from + i).padStart(2, '0')}`)
const request = (
  from: number,
  to: number,
  candidateUnitIds: string[],
  extra: Partial<AllocationInput['request']> = {},
) => ({ nights: nights(from, to), candidateUnitIds, mode: 'any' as const, quantity: 1, ...extra })
const stay = (bookingId: string, unitId: string, from: number, to: number): MovableStay => ({
  bookingId,
  nights: nights(from, to),
  candidateUnitIds: ['U1', 'U2'],
  unitIds: [unitId],
})
const both = ['U1', 'U2']

test('takes the first free room without moving anyone', () => {
  expect(allocate({ request: request(1, 2, ['U2', 'U1']), fixed: [], movable: [] })).toEqual({
    unitIds: ['U1'],
    moves: [],
  })
  const fixed = [{ unitId: 'U1', night: '2027-01-02' }]
  expect(allocate({ request: request(1, 2, both), fixed, movable: [] })?.unitIds).toEqual(['U2'])
})

test('a stay can start on the night another ends', () => {
  const fixed = nights(1, 2).map((night) => ({ unitId: 'U1', night }))
  expect(allocate({ request: request(3, 3, ['U1']), fixed, movable: [] })).toEqual({
    unitIds: ['U1'],
    moves: [],
  })
})

test('moves one stay when no single room is free throughout', () => {
  const movable = [stay('A', 'U1', 1, 1), stay('B', 'U2', 3, 3)]
  const input: AllocationInput = { request: request(1, 3, both), fixed: [], movable }
  const result = allocate(input)
  expect(result?.moves).toHaveLength(1)
  expect(problems(input, result)).toEqual([])
})

test('fixed stays are never moved', () => {
  const fixed = [
    { unitId: 'U1', night: '2027-01-01' },
    { unitId: 'U2', night: '2027-01-03' },
  ]
  expect(allocate({ request: request(1, 3, both), fixed, movable: [] })).toBeNull()
})

test('a whole property needs every room, once', () => {
  const all = request(1, 2, both, { mode: 'all' })
  expect(allocate({ request: all, fixed: [], movable: [] })?.unitIds).toEqual(both)
  const fixed = [{ unitId: 'U2', night: '2027-01-02' }]
  expect(allocate({ request: all, fixed, movable: [] })).toBeNull()
  expect(allocate({ request: { ...all, quantity: 2 }, fixed: [], movable: [] })).toBeNull()
  expect(allocate({ request: { ...all, candidateUnitIds: [] }, fixed: [], movable: [] })).toBeNull()
})

test('two rooms are two different rooms', () => {
  const two = request(1, 1, ['U1', 'U2', 'U3'], { quantity: 2 })
  expect(allocate({ request: two, fixed: [], movable: [] })?.unitIds).toEqual(['U1', 'U2'])
  expect(
    allocate({ request: { ...two, candidateUnitIds: ['U1'] }, fixed: [], movable: [] }),
  ).toBeNull()
})

test('a full night is refused', () => {
  const movable = [stay('A', 'U1', 1, 2), stay('B', 'U2', 2, 3)]
  expect(allocate({ request: request(1, 3, both), fixed: [], movable })).toBeNull()
})

test('500 random cases agree with trying every arrangement', () => {
  const random = seeded(7)
  let found = 0
  let moved = 0
  for (let round = 0; round < 500; round++) {
    const input = randomCase(random)
    const result = allocate(input)
    if (result) {
      found++
      if (result.moves.length > 0) moved++
      expect(problems(input, result), `round ${round}`).toEqual([])
    } else expect(bruteForce(input), `round ${round}: ${JSON.stringify(input)}`).toBe(false)
  }
  // Otherwise the cases would prove nothing.
  expect(found).toBeGreaterThan(50)
  expect(found).toBeLessThan(450)
  expect(moved).toBeGreaterThan(20)
})

test('a busy hotel is answered quickly', () => {
  const units = Array.from({ length: 30 }, (_, i) => `U${String(i).padStart(2, '0')}`)
  // Every room is taken on alternating halves of the stay, so each night has space for 15.
  const movable = units.map((unitId, i) => ({
    ...stay(`B${i}`, unitId, i % 2 ? 1 : 6, i % 2 ? 5 : 10),
    candidateUnitIds: units,
  }))
  const started = Date.now()
  const input: AllocationInput = { request: request(1, 10, units), fixed: [], movable }
  expect(problems(input, allocate(input))).toEqual([])
  expect(Date.now() - started).toBeLessThan(1000)
})

/** What is wrong with an answer: overlaps, rooms outside the choice, lost or resized stays. */
function problems(input: AllocationInput, result: ReturnType<typeof allocate>): string[] {
  if (!result) return ['no answer']
  const wrong: string[] = []
  const taken = new Set(input.fixed.map((f) => `${f.unitId}/${f.night}`))
  const place = (name: string, unitIds: string[], stayNights: string[], allowed: string[]) => {
    for (const unit of unitIds) {
      if (!allowed.includes(unit)) wrong.push(`${name} may not use ${unit}`)
      for (const night of stayNights) {
        if (taken.has(`${unit}/${night}`)) wrong.push(`${name} overlaps in ${unit} on ${night}`)
        taken.add(`${unit}/${night}`)
      }
    }
  }
  const { request: r } = input
  if (result.unitIds.length !== (r.mode === 'all' ? r.candidateUnitIds.length : r.quantity)) {
    wrong.push('wrong number of rooms')
  }
  place('request', result.unitIds, r.nights, r.candidateUnitIds)
  const moves = new Map(result.moves.map((move) => [move.bookingId, move.unitIds]))
  for (const movable of input.movable) {
    const unitIds = moves.get(movable.bookingId) ?? movable.unitIds
    if (unitIds.length !== movable.unitIds.length) wrong.push(`${movable.bookingId} lost a room`)
    place(movable.bookingId, unitIds, movable.nights, movable.candidateUnitIds)
    moves.delete(movable.bookingId)
  }
  if (moves.size > 0) wrong.push('moved an unknown stay')
  return wrong
}

function bruteForce({ request: r, fixed, movable }: AllocationInput): boolean {
  const slots = [
    ...(r.mode === 'all'
      ? r.candidateUnitIds.map((unit) => ({ nights: r.nights, units: [unit] }))
      : Array.from({ length: r.quantity }, () => ({
          nights: r.nights,
          units: r.candidateUnitIds,
        }))),
    ...movable.flatMap((m) =>
      m.unitIds.map(() => ({ nights: m.nights, units: m.candidateUnitIds })),
    ),
  ]
  const taken = new Set(fixed.map((f) => `${f.unitId}/${f.night}`))
  const fill = (index: number): boolean => {
    const slot = slots[index]
    if (!slot) return true
    return slot.units.some((unit) => {
      const keys = slot.nights.map((night) => `${unit}/${night}`)
      if (keys.some((key) => taken.has(key))) return false
      for (const key of keys) taken.add(key)
      const works = fill(index + 1)
      for (const key of keys) taken.delete(key)
      return works
    })
  }
  return fill(0)
}

function randomCase(random: () => number): AllocationInput {
  const pick = (max: number) => Math.floor(random() * max)
  const units = ['U1', 'U2', 'U3', 'U4', 'U5'].slice(0, 2 + pick(4))
  const some = () => {
    const chosen = units.filter(() => random() < 0.7)
    return chosen.length > 0 ? chosen : units
  }
  const span = () => {
    const from = 1 + pick(8)
    return nights(from, Math.min(8, from + pick(4)))
  }
  const taken = new Set<string>()
  const free = (unit: string, list: string[]) =>
    list.every((night) => !taken.has(`${unit}/${night}`))
  const take = (unit: string, list: string[]) => {
    for (const night of list) taken.add(`${unit}/${night}`)
  }
  const fixed: AllocationInput['fixed'] = []
  const movable: MovableStay[] = []
  for (let i = 0; i < 4 + pick(9); i++) {
    const list = span()
    const candidateUnitIds = some()
    const wanted = random() < 0.2 ? 2 : 1
    const unitIds = candidateUnitIds.filter((unit) => free(unit, list)).slice(0, wanted)
    if (unitIds.length < wanted) continue
    for (const unit of unitIds) take(unit, list)
    if (random() < 0.15) {
      for (const unitId of unitIds) for (const night of list) fixed.push({ unitId, night })
    } else movable.push({ bookingId: `B${i}`, nights: list, candidateUnitIds, unitIds })
  }
  const mode = random() < 0.15 ? 'all' : 'any'
  return {
    request: {
      nights: span(),
      candidateUnitIds: some(),
      mode,
      quantity: mode === 'any' && random() < 0.3 ? 2 : 1,
    },
    fixed,
    movable,
  }
}

/** Mulberry32: the same cases on every run. */
function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
