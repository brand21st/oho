'use client'

import { useParams } from 'next/navigation'
import { type ReactNode, useEffect } from 'react'
import { NotAvailable } from '@/components/not-available'
import { SignedIn, useMe } from '@/components/session'
import { Shell } from '@/components/shell/shell'
import { keepLastProperty } from '@/lib/last-property'
import { PropertyContext } from '@/lib/property'

export default function PropertyLayout({ children }: { children: ReactNode }) {
  return (
    <SignedIn>
      <InProperty>{children}</InProperty>
    </SignedIn>
  )
}

function InProperty({ children }: { children: ReactNode }) {
  const { propertyId } = useParams<{ propertyId: string }>()
  const choice = useMe()
    .businesses.flatMap((business) =>
      business.properties.map((property) => ({ business, property })),
    )
    .find(({ property }) => property.id === propertyId)
  const isKnown = choice !== undefined
  useEffect(() => {
    if (isKnown) keepLastProperty(propertyId)
  }, [isKnown, propertyId])
  if (!choice) return <NotAvailable />
  return (
    <PropertyContext value={choice}>
      <Shell key={propertyId}>{children}</Shell>
    </PropertyContext>
  )
}
