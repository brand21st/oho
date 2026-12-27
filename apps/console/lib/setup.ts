import type { OwnerProperty, SetupStep } from '@easybook/contracts/console'

/** What an added property still needs. The API works out the same for someone's first one. */
export function stepOf(property: OwnerProperty): SetupStep | null {
  if (!property.address || !property.pinCode || !property.phoneE164) return 'property_contact'
  const types = property.listings.filter((listing) => listing.active)
  if (types.length === 0) return 'rooms'
  return types.some((listing) => listing.rates) ? null : 'prices'
}
