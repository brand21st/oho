import { indiaToday } from '@easybook/domain'
import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { cache } from 'react'
import { BrandLink } from '@/components/brand-link'
import { DemoStrip } from '@/components/demo-strip'
import { PlaceList, WhyBook } from '@/components/home-sections'
import { SkipLink } from '@/components/skip-link'
import { CategoryRow } from '@/components/stays/category-row'
import { HeroStack } from '@/components/stays/hero-stack'
import { KindLinks } from '@/components/stays/kind-filter'
import { PriceProvider } from '@/components/stays/live-price'
import { SearchBar } from '@/components/stays/search-bar'
import { RowCard, StayCardView } from '@/components/stays/stay-card'
import { StayRow } from '@/components/stays/stay-row'
import { actionClass, StaysEmpty, StaysError } from '@/components/stays/stays-message'
import { getStays } from '@/lib/api'
import { EMPTY_SEARCH, parseSearch, searchQuery } from '@/lib/search'
import { fill, text } from '@/lib/text'

const WIDTH = 'mx-auto max-w-[90rem] px-4 sm:px-8'
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

const FIRST = 12 // stays shown here; the results page has them all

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

  const stays = await loadStays()
  const browsing = stays !== null && stays.length > 0
  const offers = browsing ? stays.filter((stay) => stay.hasOffer) : []
  const trending = browsing ? stays.filter((stay) => stay.trending) : []
  const stack = [...trending, ...offers.filter((stay) => !stay.trending)].slice(0, 5)

  return (
    <PriceProvider url="/api/public/stays/prices" idField="slug">
      <SkipLink />
      {stays?.some((stay) => stay.isDemo) && <DemoStrip />}
      <header className="on-ink bg-ink text-paper">
        <div className="mx-auto max-w-[90rem] px-4 pt-3 sm:px-8">
          <BrandLink />
          <div
            className={`grid gap-x-12 pt-6 pb-18 sm:pt-8 sm:pb-20 ${stack.length > 1 ? 'lg:grid-cols-[1fr_31rem] lg:items-center' : ''}`}
          >
            <div>
              <h1 className="max-w-[16ch] text-[clamp(2.5rem,5.6vw,5.25rem)] leading-[0.98] font-bold tracking-[-0.03em]">
                {text.home.heading}
              </h1>
              <p className="mt-5 max-w-[44ch] text-lg text-mist">{text.home.intro}</p>
            </div>
            {stack.length > 1 && <HeroStack stays={stack} />}
          </div>
        </div>
      </header>

      <main className="pb-20">
        {/* The search stays at the top of the screen for as long as this block is in view. */}
        <div>
          <SearchBar search={EMPTY_SEARCH} today={today} />
          <div className={WIDTH}>
            <CategoryRow />
          </div>
          {offers.length > 0 && (
            <div className="on-ink mt-8 bg-ink py-12 text-paper sm:py-16">
              <div className={WIDTH}>
                <StayRow title={text.offers.title} note={text.offers.note}>
                  {offers.map((stay) => (
                    <RowCard key={stay.slug} stay={stay} />
                  ))}
                </StayRow>
              </div>
            </div>
          )}
          {trending.length > 0 && (
            <div className={`${WIDTH} pt-12 sm:pt-16`}>
              <StayRow title={text.trending.title} note={text.trending.note}>
                {trending.map((stay) => (
                  <RowCard key={stay.slug} stay={stay} />
                ))}
              </StayRow>
            </div>
          )}
          <section
            id="stays"
            aria-labelledby="stays-title"
            className={`${WIDTH} ${browsing ? 'py-12 sm:py-16' : 'pt-6 pb-16'}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <h2 id="stays-title" className="text-3xl font-semibold tracking-tight sm:text-4xl">
                {text.results.heading}
              </h2>
              <KindLinks />
            </div>
            {stays === null ? (
              <StaysError />
            ) : stays.length === 0 ? (
              <StaysEmpty today={today} />
            ) : (
              <>
                <div className="mt-6 grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {stays.slice(0, FIRST).map((stay) => (
                    <StayCardView key={stay.slug} stay={stay} eager={false} />
                  ))}
                </div>
                <div className="mt-10 text-center">
                  <Link href="/stays" className={actionClass}>
                    {fill(text.results.seeAll, { count: stays.length })}
                  </Link>
                </div>
              </>
            )}
          </section>
        </div>
        {browsing && (
          <>
            <WhyBook />
            <PlaceList stays={stays} />
          </>
        )}
      </main>
    </PriceProvider>
  )
}
