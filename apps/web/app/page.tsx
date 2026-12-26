import type { Metadata } from 'next'
import { cache } from 'react'
import { BrandLink } from '@/components/brand-link'
import { DemoStrip } from '@/components/demo-strip'
import { CategoryRow } from '@/components/stays/category-row'
import { KindFilter } from '@/components/stays/kind-filter'
import { PriceProvider } from '@/components/stays/live-price'
import { SearchBar } from '@/components/stays/search-bar'
import { StayCardView } from '@/components/stays/stay-card'
import { StaysEmpty, StaysError } from '@/components/stays/stays-message'
import { getStays } from '@/lib/api'
import { parseSearch, searchQuery } from '@/lib/search'
import { fill, text } from '@/lib/text'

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

  return (
    <>
      <a
        href="#stays"
        className="sr-only z-10 rounded bg-marigold px-4 py-3 font-semibold text-ink-deep focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
      >
        {text.skip}
      </a>
      {stays?.some((stay) => stay.isDemo) && <DemoStrip />}
      <header className="on-ink bg-ink text-paper">
        <div className="mx-auto max-w-[90rem] px-4 pt-3 sm:px-8">
          <BrandLink />
          <div className="grid gap-4 pt-6 pb-18 sm:pt-8 sm:pb-20 lg:grid-cols-[1fr_22rem] lg:items-end">
            <h1 className="max-w-[23ch] text-[clamp(2.5rem,5vw,4.5rem)] leading-[0.98] font-bold tracking-[-0.03em]">
              {text.home.heading}
            </h1>
            <p className="max-w-[44ch] text-lg text-mist">{text.home.intro}</p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[90rem] px-4 pb-20 sm:px-8">
        <SearchBar key={query} search={search} />
        <CategoryRow search={search} />
        <div
          className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3"
          id="stays"
        >
          <h2 className="text-2xl font-semibold tracking-tight">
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
            <PriceProvider url={`/api/public/stays/prices${query}`} idField="slug">
              <div className="mt-6 grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {stays.map((stay, index) => (
                  <StayCardView key={stay.slug} stay={stay} eager={index < 4} />
                ))}
              </div>
            </PriceProvider>
          </>
        )}
      </main>
    </>
  )
}
