'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { Brand } from '@/components/brand'
import { SignedIn, useMe } from '@/components/session'
import { Loading, Message } from '@/components/ui/state'
import { lastProperty } from '@/lib/last-property'
import { startPath } from '@/lib/start'
import { text } from '@/lib/text'

export default function StartPage() {
  return (
    <SignedIn>
      <Start />
    </SignedIn>
  )
}

function Start() {
  const me = useMe()
  const router = useRouter()
  const path = startPath(me, lastProperty())
  useEffect(() => {
    if (path) router.replace(path)
  }, [path, router])
  if (path) return <Loading />
  if (me.businesses.every((business) => business.properties.length === 0)) {
    return (
      <main>
        <Message title={text.start.noneTitle} body={text.start.noneBody} />
      </main>
    )
  }
  return (
    <main className="mx-auto grid max-w-md gap-6 px-5 py-8 sm:py-16">
      <Brand />
      <h1 className="text-3xl font-bold">{text.start.chooseTitle}</h1>
      <ul className="grid gap-2">
        {me.businesses.flatMap((business) =>
          business.properties.map((property) => (
            <li key={property.id}>
              <Link
                href={`/app/${property.id}`}
                className="block rounded-xl border border-line bg-white p-4 hover:bg-wash"
              >
                <span className="block text-lg font-semibold break-words">{property.name}</span>
                <span className="text-leaf">{business.name}</span>
              </Link>
            </li>
          )),
        )}
      </ul>
    </main>
  )
}
