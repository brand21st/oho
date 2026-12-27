import { indiaToday } from '@easybook/domain'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { cache, Suspense } from 'react'
import { BrandLink } from '@/components/brand-link'
import { DemoStrip } from '@/components/demo-strip'
import { SavedLink } from '@/components/home/saved-link'
import { SiteFooter } from '@/components/home/site-footer'
import { AmenityList } from '@/components/stays/amenity-list'
import { CountView } from '@/components/stays/count-view'
import { Gallery } from '@/components/stays/gallery'
import { RoomRate } from '@/components/stays/live-price'
import { RememberStay } from '@/components/stays/remember-stay'
import { RoomDates } from '@/components/stays/room-dates'
import { SaveButton } from '@/components/stays/save-button'
import { SimilarStays } from '@/components/stays/similar-stays'
import { TownPlaces } from '@/components/stays/town-places'
import { getStay } from '@/lib/api'
import { parseSearch, photosPath, searchDates, staysPath } from '@/lib/search'
import { serverText } from '@/lib/server-text'
import { placeText, roomSleepsText } from '@/lib/stay-text'
import { fill, text } from '@/lib/text'

type Props = {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}
const loadStay = cache(getStay)
const titleClass = 'text-xl font-semibold tracking-tight sm:text-[1.375rem]'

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
  const dates = searchDates(search)
  const { slug, name, kind, city, state, photos } = stay
  const tile = { slug, name, kind, city, state, photos: photos.slice(0, 1) }

  return (
    <>
      {stay.isDemo && <DemoStrip />}
      <header className="border-b border-mist bg-white">
        <div className="mx-auto flex max-w-[76rem] items-center justify-between gap-2 px-4 py-3 sm:px-8">
          <BrandLink />
          <div className="flex items-center">
            <Link
              href={staysPath({ guests, checkIn, checkOut })}
              className="inline-flex min-h-11 items-center rounded-full px-4 font-medium hover:bg-mist"
            >
              {text.stay.back}
            </Link>
            <SavedLink />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[76rem] px-4 pb-14 sm:px-8">
        <div className="mt-6 flex items-start justify-between gap-x-4">
          <div>
            <h1 className="text-2xl leading-tight font-bold tracking-tight sm:text-3xl">{name}</h1>
            <p className="mt-0.5 text-leaf">{placeText(stay)}</p>
          </div>
          <SaveButton words stay={tile} />
        </div>
        <Gallery
          photos={photos}
          slug={slug}
          href={photosPath(slug, { guests, checkIn, checkOut })}
        />
        <CountView slug={slug} />
        <RememberStay stay={tile} />

        <RoomDates
          slug={slug}
          today={today}
          plan={{ dates, guests }}
          about={
            <>
              <h2 className={titleClass}>{text.stay.about}</h2>
              <p className="mt-2 max-w-[65ch] text-lg">{stay.description}</p>
            </>
          }
        >
          {/* On phones the dates sit right above, and a link to the rooms shows them too. */}
          <h2 id="rooms" className={`max-lg:scroll-mt-52 ${titleClass}`}>
            {text.stay.rooms}
          </h2>
          <ul
            className="mt-4 divide-y divide-mist rounded-[1.25rem] border border-mist bg-white"
            aria-labelledby="rooms"
          >
            {stay.rooms.map((room) => (
              <li
                key={room.listingId}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-5"
              >
                <div className="min-w-0 basis-56 grow">
                  <h3 className="text-lg font-semibold tracking-tight">{room.name}</h3>
                  <p>{room.description}</p>
                  <p className="mt-1 text-sm text-leaf">{roomSleepsText(room)}</p>
                </div>
                <div className="basis-72">
                  <RoomRate id={room.listingId} dated={dates !== null} />
                </div>
              </li>
            ))}
          </ul>
          <h2 className={`mt-10 ${titleClass}`}>{text.stay.amenities}</h2>
          <AmenityList amenities={stay.amenities} />
          <h2 className={`mt-10 ${titleClass}`}>{serverText.stay.times}</h2>
          <p className="mt-2">
            {fill(text.stay.times, { checkIn: stay.checkInTime, checkOut: stay.checkOutTime })}
          </p>
          <TownPlaces city={city} state={state} titleClass={titleClass} />
        </RoomDates>
        {/* Sent once it is ready, so opening the stay never waits for it. */}
        <Suspense fallback={null}>
          <SimilarStays slug={slug} plan={{ guests, checkIn, checkOut }} />
        </Suspense>
      </main>
      <SiteFooter today={today} />
    </>
  )
}
