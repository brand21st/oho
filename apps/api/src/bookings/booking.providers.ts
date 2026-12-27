import { AvailabilityService } from '../availability/availability.service.js'
import { InventoryRepo } from '../availability/inventory.repo.js'
import { PricingRepo } from '../availability/pricing.repo.js'
import { HoldService } from './hold.service.js'
import { LifecycleService } from './lifecycle.service.js'

/** What both the API and the worker need to change bookings. */
export const BOOKING_SERVICES = [
  InventoryRepo,
  PricingRepo,
  AvailabilityService,
  HoldService,
  LifecycleService,
]
