import { indiaToday } from '@easybook/domain'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import { DemoStrip } from '@/components/demo-strip'
import { BottomNav } from '@/components/home/bottom-nav'
import { HomeFeed } from '@/components/home/home-feed'
import { HomeHeader } from '@/components/home/home-header'
import { HomeKind } from '@/components/home/home-kind'
import { Inspiration } from '@/components/home/inspiration'
import { SiteFooter } from '@/components/home/site-footer'
import { WhyBook } from '@/components/home/why-book'
import { SkipLink } from '@/components/skip-link'
import { PriceProvider } from '@/components/stays/live-price'
import { StaysEmpty, StaysError } from '@/components/stays/stays-message'
import { findStays, getStays } from '@/lib/api'
import { nextWeekend } from '@/lib/dates'
import { homeRows, inspirationTabs, placesOf } from '@/lib/home-rows'
import { parseSearch, searchQuery, USUAL_GUESTS } from '@/lib/search'
import { text } from '@/lib/text'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

/** One request serves both the page and its metadata. Null means the API could not be reached. */
const loadStays = cache(async () => {
  try {
    return await getStays()
  } catch (error) {
    console.error('Loading stays failed:', error)
    return null
  }
})

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  await searchParams // the page is made for each request, so the build must not ask the API
  return (await loadStays())?.some((stay) => stay.isDemo) ? { robots: { index: false } } : {}
}

export default async function HomePage({ searchParams }: Props) {
  // Results used to live here, so older links still arrive with a search. A category was an amenity.
  const { category, ...params } = await searchParams
  const today = indiaToday(new Date())
  const old = searchQuery(parseSearch({ ...params, ...(category && { amenity: category }) }, today))
  if (old) redirect(`/stays${old}`)

  const dates = nextWeekend(today)
  const [stays, weekend] = await Promise.all([
    loadStays(),
    // Without an answer the page only misses its weekend row.
    findStays(searchQuery({ ...dates, guests: USUAL_GUESTS })).catch(() => null),
  ])

  return (
    <PriceProvider url="/api/public/stays/prices" idField="slug">
      <HomeKind>
        <SkipLink />
        {stays?.some((stay) => stay.isDemo) && <DemoStrip />}
        <HomeHeader today={today} places={placesOf(stays ?? [])} />
        <main className="mx-auto max-w-[90rem] px-4 pt-5 pb-14 sm:px-8">
          <h1 className="text-2xl leading-tight font-bold tracking-tight sm:text-3xl">
            {text.home.heading}
          </h1>
          <p className="mt-1 mb-4 text-leaf sm:mb-5">{text.home.intro}</p>
          {stays === null ? (
            <StaysError />
          ) : stays.length === 0 ? (
            <StaysEmpty today={today} />
          ) : (
            <>
              <HomeFeed rows={homeRows({ stays, weekend: weekend?.stays ?? [], dates, today })} />
              <div className="mt-12">
                <WhyBook />
              </div>
            </>
          )}
        </main>
        <SiteFooter today={today}>
          {stays && stays.length > 0 && <Inspiration tabs={inspirationTabs(stays)} />}
        </SiteFooter>
        <BottomNav here="explore" />
      </HomeKind>
    </PriceProvider>
  )
}
