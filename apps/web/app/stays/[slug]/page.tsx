import { indiaToday } from '@easybook/domain'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { BrandLink } from '@/components/brand-link'
import { DemoStrip } from '@/components/demo-strip'
import { AmenityList } from '@/components/stays/amenity-list'
import { CountView } from '@/components/stays/count-view'
import { Gallery } from '@/components/stays/gallery'
import { LivePrice } from '@/components/stays/live-price'
import { RememberStay } from '@/components/stays/remember-stay'
import { RoomDates } from '@/components/stays/room-dates'
import { SaveButton } from '@/components/stays/save-button'
import { getStay } from '@/lib/api'
import { parseSearch, searchDates, staysPath } from '@/lib/search'
import { serverText } from '@/lib/server-text'
import { placeText, roomSleepsText } from '@/lib/stay-text'
import { fill, text } from '@/lib/text'

type Props = {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}
const loadStay = cache(getStay)

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const stay = await loadStay((await params).slug)
  if (!stay) return {}
  return {
    title: fill(serverText.meta.stayTitle, { name: stay.name, city: stay.city }),
    description: stay.description,
    robots: stay.isDemo ? { index: false } : undefined,
  }
}

export default async function StayPage({ params, searchParams }: Props) {
  const stay = await loadStay((await params).slug)
  if (!stay) notFound()
  const today = indiaToday(new Date())
  const search = parseSearch(await searchParams, today)
  const { guests, checkIn, checkOut } = search
  const { slug, name, kind, city, state, photos } = stay
  const tile = { slug, name, kind, city, state, photos: photos.slice(0, 1) }

  return (
    <>
      {stay.isDemo && <DemoStrip />}
      <header className="on-ink bg-ink text-paper">
        <div className="mx-auto flex max-w-[76rem] items-center justify-between px-4 py-3 sm:px-8">
          <BrandLink />
          <Link
            href={staysPath({ guests, checkIn, checkOut })}
            className="inline-flex min-h-11 items-center font-medium hover:underline"
          >
            {text.stay.back}
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-[76rem] px-4 pb-20 sm:px-8">
        <div className="mt-8 flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <h1 className="text-[clamp(2rem,5vw,3.5rem)] leading-none font-bold tracking-[-0.025em]">
            {stay.name}
          </h1>
          <SaveButton words stay={tile} />
        </div>
        <p className="mt-3 text-lg text-leaf">{placeText(stay)}</p>
        <Gallery photos={stay.photos} name={stay.name} slug={stay.slug} />
        <CountView slug={stay.slug} />
        <RememberStay stay={tile} />

        <div className="mt-12 grid gap-12 lg:grid-cols-[1fr_20rem]">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">{text.stay.about}</h2>
            <p className="mt-3 max-w-[65ch] text-lg">{stay.description}</p>

            <h2 id="rooms" className="mt-12 text-2xl font-semibold tracking-tight">
              {text.stay.rooms}
            </h2>
            <RoomDates slug={stay.slug} today={today} plan={{ dates: searchDates(search), guests }}>
              <ul className="mt-4 border-t border-mist" aria-labelledby="rooms">
                {stay.rooms.map((room) => (
                  <li
                    key={room.listingId}
                    className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-mist py-5"
                  >
                    <div className="min-w-0 basis-80 grow">
                      <h3 className="text-xl font-semibold tracking-tight">{room.name}</h3>
                      <p>{room.description}</p>
                      <p className="text-leaf">{roomSleepsText(room)}</p>
                    </div>
                    <LivePrice id={room.listingId} />
                  </li>
                ))}
              </ul>
            </RoomDates>
          </div>

          <aside>
            <div className="rounded-md bg-mist p-6">
              <h2 className="text-xl font-semibold tracking-tight">{text.stay.soonTitle}</h2>
              <p className="mt-2">{text.stay.soonBody}</p>
              <p className="mt-4">
                {fill(text.stay.times, { checkIn: stay.checkInTime, checkOut: stay.checkOutTime })}
              </p>
            </div>
            <h2 className="mt-10 text-2xl font-semibold tracking-tight">{text.stay.amenities}</h2>
            <AmenityList amenities={stay.amenities} />
          </aside>
        </div>
      </main>
    </>
  )
}
