import type { LocalDate } from './dates.js'

export interface MovableStay {
  bookingId: string
  nights: LocalDate[]
  candidateUnitIds: string[]
  /** The rooms it has now, one per room booked. */
  unitIds: string[]
}

export interface AllocationInput {
  /** `all` books every candidate together, as for a whole home. */
  request: {
    nights: LocalDate[]
    candidateUnitIds: string[]
    mode: 'any' | 'all'
    quantity: number
  }
  fixed: Array<{ unitId: string; night: LocalDate }>
  movable: MovableStay[]
}

export interface Allocation {
  unitIds: string[]
  /** Stays that change room, with all their new rooms. */
  moves: Array<{ bookingId: string; unitIds: string[] }>
}

const MAX_STEPS = 20_000

/** One stay to place: `rooms` rooms, all for the same nights. */
interface Task {
  nights: bigint
  /** In the order to try them. */
  units: string[]
  rooms: number
  placed: string[]
  /** Rooms already tried in full for this stay, so the same set is not tried in another order. */
  spent: Set<string>
}

/**
 * Finds rooms for a stay, moving other stays between rooms only when it must. Returns null when it
 * does not fit. It also gives up after a fixed number of steps, which may refuse a rare possible
 * booking but never makes two stays overlap.
 */
export function allocate({ request, fixed, movable }: AllocationInput): Allocation | null {
  const bits = new Map<LocalDate, bigint>()
  const mask = (nights: LocalDate[]) => {
    let result = 0n
    for (const night of nights) {
      let bit = bits.get(night)
      if (bit === undefined) {
        bit = 1n << BigInt(bits.size)
        bits.set(night, bit)
      }
      result |= bit
    }
    return result
  }

  const nights = mask(request.nights)
  const candidates = [...new Set(request.candidateUnitIds)].sort()
  const whole = request.mode === 'all'
  if (candidates.length === 0 || (whole && request.quantity !== 1)) return null
  const rooms = whole ? candidates.length : request.quantity

  /** The nights each room is taken, first by stays that cannot move. */
  const taken = new Map<string, bigint>()
  const isFree = (unit: string, wanted: bigint) => ((taken.get(unit) ?? 0n) & wanted) === 0n
  const toggle = (unit: string, wanted: bigint) => taken.set(unit, (taken.get(unit) ?? 0n) ^ wanted)
  for (const { unitId, night } of fixed)
    taken.set(unitId, (taken.get(unitId) ?? 0n) | mask([night]))

  // A room blocked by a fixed stay can never be used, so this is the most there could be.
  const usable = candidates.filter((unit) => isFree(unit, nights))
  if (usable.length < rooms) return null

  const stays = movable.map((stay) => ({ stay, nights: mask(stay.nights) }))
  const conflicts = new Map(usable.map((unit) => [unit, 0]))
  for (const { stay, nights: held } of stays) {
    if ((held & nights) === 0n) continue
    for (const unit of stay.unitIds) {
      const count = conflicts.get(unit)
      if (count !== undefined) conflicts.set(unit, count + 1)
    }
  }
  const free = usable.filter((unit) => conflicts.get(unit) === 0)
  if (free.length >= rooms) return { unitIds: free.slice(0, rooms), moves: [] }

  // On each night, stays that can only use these same rooms need their share of them.
  const choice = new Set(candidates)
  for (const night of request.nights) {
    const bit = mask([night])
    let left = candidates.filter((unit) => isFree(unit, bit)).length
    for (const { stay, nights: held } of stays) {
      if ((held & bit) !== 0n && stay.candidateUnitIds.every((unit) => choice.has(unit))) {
        left -= stay.unitIds.length
      }
    }
    if (left < rooms) return null
  }

  const task = (wanted: bigint, units: string[], count: number): Task => ({
    nights: wanted,
    units,
    rooms: count,
    placed: [],
    spent: new Set(),
  })
  const byConflicts = usable.toSorted((a, b) => (conflicts.get(a) ?? 0) - (conflicts.get(b) ?? 0))
  const requested = task(nights, byConflicts, rooms)
  const tasks = [requested]
  const tasksByStay = new Map<MovableStay, Task>()

  // Only stays linked to the request by a shared room and night can matter. The rest stay put.
  const waiting = new Set(stays)
  for (const current of tasks) {
    for (const entry of waiting) {
      const { stay, nights: held } = entry
      const linked =
        (held & current.nights) !== 0n &&
        stay.candidateUnitIds.some((unit) => current.units.includes(unit))
      if (!linked) continue
      waiting.delete(entry)
      const others = stay.candidateUnitIds.filter((unit) => !stay.unitIds.includes(unit)).sort()
      const added = task(held, [...stay.unitIds, ...others], stay.unitIds.length)
      tasksByStay.set(stay, added)
      tasks.push(added)
    }
  }
  for (const { stay, nights: held } of waiting) {
    for (const unit of stay.unitIds) taken.set(unit, (taken.get(unit) ?? 0n) | held)
  }

  let steps = 0
  const place = (): boolean => {
    let next: Task | undefined
    let options: string[] = []
    let slack = Number.POSITIVE_INFINITY
    for (const candidate of tasks) {
      const missing = candidate.rooms - candidate.placed.length
      if (missing === 0) continue
      const open = candidate.units.filter(
        (unit) => !candidate.spent.has(unit) && isFree(unit, candidate.nights),
      )
      if (open.length < missing) return false
      if (open.length - missing < slack) {
        slack = open.length - missing
        next = candidate
        options = open
      }
    }
    if (!next) return true

    const tried: string[] = []
    let works = false
    for (const unit of options) {
      if (++steps > MAX_STEPS) break
      toggle(unit, next.nights)
      next.placed.push(unit)
      works = place()
      if (works) break
      next.placed.pop()
      toggle(unit, next.nights)
      next.spent.add(unit)
      tried.push(unit)
    }
    for (const unit of tried) next.spent.delete(unit)
    return works
  }
  if (!place()) return null

  const moves: Allocation['moves'] = []
  for (const [stay, { placed }] of tasksByStay) {
    if (placed.some((unit) => !stay.unitIds.includes(unit))) {
      moves.push({ bookingId: stay.bookingId, unitIds: placed.toSorted() })
    }
  }
  return { unitIds: requested.placed.toSorted(), moves }
}
