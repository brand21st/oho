import type { OwnerProperty, SetupStep } from '@easybook/contracts/console'

/** What an added property still needs. The API works out the same for someone's first one. */
export function stepOf(property: OwnerProperty): SetupStep | null {
  if (!property.address || !property.pinCode || !property.phoneE164) return 'property_contact'
  // Switched-off room types count: a hotel that is closed for a season is not unfinished.
  const types = property.listings
  if (types.length === 0) return 'rooms'
  return types.some((listing) => listing.rates) ? null : 'prices'
}
