'use client'

import type { PropertyKind } from '@easybook/contracts'
import type { Business, Me, OwnerProperty, SetupStep } from '@easybook/contracts/console'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter, useSearchParams } from 'next/navigation'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Brand } from '@/components/brand'
import { NotAvailable } from '@/components/not-available'
import { SignedIn, useMe } from '@/components/session'
import {
  ContactStep,
  PricesStep,
  PropertyContactStep,
  PropertyStep,
  RoomsStep,
} from '@/components/setup/steps'
import { AccountMenu } from '@/components/shell/shell'
import { Loading, LoadProblem } from '@/components/ui/state'
import { api } from '@/lib/api'
import { detailQuery } from '@/lib/property'
import { stepOf } from '@/lib/setup'
import { fill, text } from '@/lib/text'

export default function SetupPage() {
  return (
    <SignedIn>
      <Setup />
    </SignedIn>
  )
}

/** `?property=new` or `?property=<id>` sets up one more property. Otherwise it is the first one. */
function Setup() {
  const { businesses } = useMe()
  const params = useSearchParams()
  const wanted = params.get('property')
  if (!wanted) return <FirstSetup business={businesses.find(({ role }) => role === 'owner')} />
  const business = businesses.find(({ id, properties }) =>
    wanted === 'new' ? id === params.get('business') : properties.some((p) => p.id === wanted),
  )
  if (!business) return <NotAvailable />
  if (wanted === 'new') {
    return (
      <Page n={1} total={3} title={text.setup.propertyTitle}>
        <NewProperty business={business} />
      </Page>
    )
  }
  return <PropertySetup key={wanted} business={business} propertyId={wanted} />
}

function FirstSetup({ business }: { business?: Business }) {
  const queries = useQueryClient()
  const step = business ? business.nextStep : 'contact'
  const first = business?.properties[0]
  if (step === 'contact') {
    return (
      <Page n={1} total={4} title={text.setup.contactTitle}>
        <ContactStep
          business={business}
          onDone={() => queries.refetchQueries({ queryKey: ['me'] })}
        />
      </Page>
    )
  }
  if (business && step === 'property') {
    return (
      <Page n={2} total={4} title={text.setup.propertyTitle}>
        <NewProperty business={business} />
      </Page>
    )
  }
  if (business && first) {
    return <PropertySetup business={business} propertyId={first.id} step={step} first />
  }
  return <NotAvailable />
}

function NewProperty({ business }: { business: Business }) {
  const queries = useQueryClient()
  const router = useRouter()
  const params = useSearchParams()
  const [before] = useState(() => new Set(business.properties.map(({ id }) => id)))

  async function save(body: Record<string, string> & { kind: PropertyKind }) {
    // An earlier try may have worked although its answer was lost.
    const now = await queries.fetchQuery({
      queryKey: ['me'],
      queryFn: () => api<Me>('me'),
      staleTime: 0,
    })
    const mine = now.businesses.find(({ id }) => id === business.id)?.properties ?? []
    let id = mine.find((property) => !before.has(property.id) && property.name === body.name)?.id
    if (!id) {
      const options = { method: 'POST', body, businessId: business.id } as const
      id = (await api<{ id: string }>('properties', options)).id
      await queries.refetchQueries({ queryKey: ['me'] })
    }
    if (params.has('property')) router.replace(`/setup?property=${id}`)
  }
  return <PropertyStep save={save} />
}

function PropertySetup({
  business,
  propertyId,
  first = false,
  step: given,
}: {
  business: Business
  propertyId: string
  first?: boolean
  step?: SetupStep | null
}) {
  const queries = useQueryClient()
  const router = useRouter()
  const { data, error, refetch } = useQuery(detailQuery(propertyId, business.id))
  const step = first ? given : data && stepOf(data)
  // Also when it was finished before this page opened.
  useEffect(() => {
    if (step === null) router.replace(`/app/${propertyId}`)
  }, [step, propertyId, router])

  if (error && !data) return <LoadProblem error={error} retry={refetch} />
  if (!data || !step) return <Loading />

  async function onDone() {
    await Promise.all([
      queries.refetchQueries({ queryKey: ['property', propertyId] }),
      queries.refetchQueries({ queryKey: ['me'] }),
    ])
    const saved = queries.getQueryData<OwnerProperty>(['property', propertyId])
    if (saved && stepOf(saved) === null) toast(fill(text.setup.done, { name: saved.name }))
  }
  const props = { businessId: business.id, property: data, onDone }
  const total = first ? 4 : 3
  if (step === 'rooms') {
    return (
      <Page n={total - 1} total={total} title={text.setup.roomsTitle}>
        <RoomsStep {...props} />
      </Page>
    )
  }
  if (step === 'prices') {
    return (
      <Page n={total} total={total} title={text.setup.pricesTitle}>
        <PricesStep {...props} />
      </Page>
    )
  }
  return (
    <Page n={total - 2} total={total} title={fill(text.setup.detailsTitle, { name: data.name })}>
      <PropertyContactStep {...props} />
    </Page>
  )
}

function Page({
  n,
  total,
  title,
  children,
}: {
  n: number
  total: number
  title: string
  children: ReactNode
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  // Tells people who listen to the page that the next step is there.
  // biome-ignore lint/correctness/useExhaustiveDependencies: moves again for every new title
  useEffect(() => {
    heading.current?.focus()
    window.scrollTo(0, 0)
  }, [title])
  return (
    <main className="mx-auto grid max-w-xl gap-6 px-5 py-6 sm:py-12">
      <div className="flex items-center justify-between">
        <Brand />
        <AccountMenu />
      </div>
      <div className="grid gap-2">
        <p className="font-semibold text-leaf">{fill(text.setup.step, { n, total })}</p>
        <div aria-hidden="true" className="flex gap-1.5">
          {Array.from({ length: total }, (_, i) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: the parts never change places
              key={i}
              className={`h-1.5 flex-1 rounded-full ${i < n ? 'bg-ink' : 'bg-mist'}`}
            />
          ))}
        </div>
        <h1
          ref={heading}
          tabIndex={-1}
          className="mt-2 text-3xl font-bold break-words outline-none"
        >
          {title}
        </h1>
      </div>
      {children}
    </main>
  )
}
