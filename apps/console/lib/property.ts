'use client'

import { can, type Permission } from '@easybook/contracts'
import type { Business, OwnerProperty } from '@easybook/contracts/console'
import { useQuery } from '@tanstack/react-query'
import { createContext, useContext } from 'react'
import { type ApiOptions, api } from './api'

interface PropertyChoice {
  property: Business['properties'][number]
  business: Business
}
export const PropertyContext = createContext<PropertyChoice | null>(null)

/** The property in the page's address, and what this person may do there. */
export function useProperty() {
  const choice = useContext(PropertyContext)
  if (!choice) throw new Error('useProperty needs the property layout around it')
  const { business } = choice
  return {
    ...choice,
    can: (permission: Permission) => can(business.role, permission),
    /** Asks the API in the name of this property's business. */
    send: <T>(path: string, options?: Omit<ApiOptions, 'businessId'>) =>
      api<T>(path, { ...options, businessId: business.id }),
  }
}

export const detailQuery = (propertyId: string, businessId: string) => ({
  queryKey: ['property', propertyId],
  queryFn: () => api<OwnerProperty>(`properties/${propertyId}`, { businessId }),
})
export function usePropertyDetail() {
  const { property, business } = useProperty()
  return useQuery(detailQuery(property.id, business.id))
}
