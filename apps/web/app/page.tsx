import type { Metadata } from 'next'
import { cache } from 'react'
import { BrandLink } from '@/components/brand-link'
import { DemoStrip } from '@/components/demo-strip'
import { PlaceList, WhyBook } from '@/components/home-sections'
import { CategoryRow } from '@/components/stays/category-row'
import { HeroStack } from '@/components/stays/hero-stack'
import { KindFilter } from '@/components/stays/kind-filter'
import { PriceProvider } from '@/components/stays/live-price'
import { ResultsInView } from '@/components/stays/results-in-view'
import { SearchBar } from '@/components/stays/search-bar'
import { RowCard, StayCardView } from '@/components/stays/stay-card'
import { StayRow } from '@/components/stays/stay-row'
import { StaysEmpty, StaysError } from '@/components/stays/stays-message'
import { getStays } from '@/lib/api'
import { parseSearch, searchQuery } from '@/lib/search'
import { fill, text } from '@/lib/text'

const WIDTH = 'mx-auto max-w-[90rem] px-4 sm:px-8'
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

/** One request serves both the page and its metadata. Null means the API could not be reached. */
const loadStays = cache(async (query: string) => {
  try {
    return await getStays(query)
  } catch (error) {
    console.error('Loading stays failed:', error)
    return null
  }
})

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const stays = await loadStays(searchQuery(parseSearch(await searchParams)))
  return stays?.some((stay) => stay.isDemo) ? { robots: { index: false } } : {}
}

export default async function HomePage({ searchParams }: Props) {
  const search = parseSearch(await searchParams)
  const query = searchQuery(search)
  const stays = await loadStays(query)
  // Someone who has searched wants results, so the rest of the page steps aside.
  const browsing = query === '' && stays !== null && stays.length > 0
  const offers = browsing ? stays.filter((stay) => stay.hasOffer) : []
  const trending = browsing ? stays.filter((stay) => stay.trending) : []
  const stack = [...trending, ...offers.filter((stay) => !stay.trending)].slice(0, 5)

  return (
    <PriceProvider url={`/api/public/stays/prices${query}`} idField="slug">
      <a
        href="#stays"
        className="sr-only z-30 rounded bg-marigold px-4 py-3 font-semibold text-ink-deep focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        {text.skip}
      </a>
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
          <ResultsInView query={query} target="stays" />
          <SearchBar key={query} search={search} />
          <div className={WIDTH}>
            <CategoryRow search={search} />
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
                {search.where
                  ? fill(text.results.headingWhere, { where: search.where })
                  : text.results.heading}
              </h2>
              <KindFilter search={search} />
            </div>
            {stays === null ? (
              <StaysError />
            ) : stays.length === 0 ? (
              <StaysEmpty />
            ) : (
              <>
                <p className="mt-1 text-leaf" role="status">
                  {fill(stays.length === 1 ? text.results.one : text.results.other, {
                    count: stays.length,
                  })}
                </p>
                <div className="mt-6 grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {stays.map((stay, index) => (
                    <StayCardView key={stay.slug} stay={stay} eager={!browsing && index < 4} />
                  ))}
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
