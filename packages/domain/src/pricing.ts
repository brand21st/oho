import { AppError } from '@easybook/contracts'
import { type LocalDate, stayNights } from './dates.js'

export interface RatePlan {
  basePaise: number
  weekendPaise: number | null
  /** 0 = Sunday. */
  weekendDays: number[]
  // Guest limits are per room; extra charges are per night.
  includedAdults: number
  maxAdults: number
  maxChildren: number
  extraAdultPaise: number
  extraChildPaise: number
  minNights: number
  overrides: Record<LocalDate, number>
}

/** The rate for a room price from `fromPaise` to `toPaise`, both included. */
export interface TaxSlab {
  fromPaise: number
  toPaise: number | null
  rateBps: number
  effectiveFrom: LocalDate
}

export interface StayRequest {
  checkIn: LocalDate
  checkOut: LocalDate
  quantity: number
  adults: number
  children: number
}

export interface NightPrice {
  night: LocalDate
  amountPaise: number
  taxPaise: number
}

export interface Quote {
  nights: NightPrice[]
  subtotalPaise: number
  taxPaise: number
  totalPaise: number
}

/** Keep the price order and extra guests in step with `listing_stay` in the database. */
export function quoteStay(
  plan: RatePlan,
  stay: StayRequest,
  tax: { registered: boolean; slabs: TaxSlab[] },
  options: { nightlyOverridePaise?: number; ignoreMinNights?: boolean } = {},
): Quote {
  const { quantity, adults, children } = stay
  if (adults > plan.maxAdults * quantity || children > plan.maxChildren * quantity) {
    throw new AppError('TOO_MANY_GUESTS', 'Too many guests for the chosen rooms')
  }
  const dates = stayNights(stay.checkIn, stay.checkOut)
  if (dates.length < plan.minNights && !options.ignoreMinNights) {
    throw new AppError('INVALID_STAY', `The shortest stay here is ${plan.minNights} nights`)
  }

  const extraAdults = Math.max(0, adults - plan.includedAdults * quantity)
  const extrasPaise = extraAdults * plan.extraAdultPaise + children * plan.extraChildPaise
  const nights = dates.map((night) => {
    const amountPaise =
      options.nightlyOverridePaise === undefined
        ? roomPaise(plan, night) * quantity + extrasPaise
        : options.nightlyOverridePaise * quantity
    const rateBps = tax.registered
      ? rateFor(tax.slabs, night, Math.floor(amountPaise / quantity))
      : 0
    // Whole numbers throughout; adding half of the divisor rounds half up.
    return { night, amountPaise, taxPaise: Math.floor((amountPaise * rateBps + 5000) / 10000) }
  })
  const subtotalPaise = nights.reduce((sum, night) => sum + night.amountPaise, 0)
  const taxPaise = nights.reduce((sum, night) => sum + night.taxPaise, 0)
  return { nights, subtotalPaise, taxPaise, totalPaise: subtotalPaise + taxPaise }
}

function roomPaise(plan: RatePlan, night: LocalDate): number {
  const isWeekend = plan.weekendDays.includes(new Date(`${night}T00:00:00Z`).getUTCDay())
  return plan.overrides[night] ?? (isWeekend ? plan.weekendPaise : null) ?? plan.basePaise
}

/** Slabs that start on the same date form one version; a night uses the latest one in force. */
function rateFor(slabs: TaxSlab[], night: LocalDate, paise: number): number {
  const inForce = slabs.filter((slab) => slab.effectiveFrom <= night)
  const version = inForce
    .map((slab) => slab.effectiveFrom)
    .toSorted()
    .at(-1)
  const slab = inForce.find(
    (s) =>
      s.effectiveFrom === version &&
      s.fromPaise <= paise &&
      (s.toPaise === null || paise <= s.toPaise),
  )
  if (!slab) throw new AppError('TAX_NOT_CONFIGURED', `No tax rate is set for ${night}`)
  return slab.rateBps
}
