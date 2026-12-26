import { indiaToday } from '@easybook/domain'
import type { Metadata } from 'next'
import { cache } from 'react'
import { BrandLink } from '@/components/brand-link'
import { DemoStrip } from '@/components/demo-strip'
import { BottomNav } from '@/components/home/bottom-nav'
import { SavedLink } from '@/components/home/saved-link'
import { SiteFooter } from '@/components/home/site-footer'
import { SkipLink } from '@/components/skip-link'
import { FilterProvider, Results } from '@/components/stays/filter-context'
import { ClearFilters, FilterPanel } from '@/components/stays/filter-panel'
import { FilterSheet } from '@/components/stays/filter-sheet'
import { ListCard } from '@/components/stays/list-card'
import { PriceProvider } from '@/components/stays/live-price'
import { ActiveFilters, OfferStrip, SortSelect } from '@/components/stays/results-bar'
import { ResultsInView } from '@/components/stays/results-in-view'
import { SearchBar } from '@/components/stays/search-bar'
import { ShowMore } from '@/components/stays/show-more'
import { actionClass, StaysEmpty, StaysError } from '@/components/stays/stays-message'
import { findStays } from '@/lib/api'
import { guestsText, stayText } from '@/lib/dates'
import { parseSearch, type Search, searchDates, searchQuery, USUAL_GUESTS } from '@/lib/search'
import { fill, text } from '@/lib/text'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

/** One request serves both the page and its metadata. Null means the API could not be reached. */
const loadResults = cache(async (query: string) => {
  try {
    return await findStays(query)
  } catch (error) {
    console.error('Loading stays failed:', error)
    return null
  }
})

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const search = parseSearch(await searchParams, indiaToday(new Date()))
  const results = await loadResults(searchQuery(search))
  return {
    title: search.where
      ? fill(text.results.metaTitleWhere, { where: search.where })
      : text.results.metaTitle,
    ...(results?.stays.some((stay) => stay.isDemo) && { robots: { index: false } }),
  }
}

export default async function StaysPage({ searchParams }: Props) {
  const today = indiaToday(new Date())
  const search = parseSearch(await searchParams, today)
  const { where, guests, checkIn, checkOut } = search
  const dates = searchDates(search)
  const results = await loadResults(searchQuery(search))
  const count = results?.total ?? 0

  return (
    <PriceProvider
      url={`/api/public/stays/prices${searchQuery({ where, guests, checkIn, checkOut })}`}
      idField="slug"
    >
      <FilterProvider search={search}>
        <SkipLink />
        {results?.stays.some((stay) => stay.isDemo) && <DemoStrip />}
        <header className="list-header sticky top-0 z-20 border-b border-mist bg-white">
          <div className="mx-auto flex max-w-[90rem] items-center gap-3 px-4 py-2.5 has-[[data-open]]:max-lg:items-start sm:gap-8 sm:px-8">
            <BrandLink short />
            <div className="mx-auto min-w-0 max-w-[56rem] grow">
              <SearchBar
                key={`${where}/${guests}/${checkIn}/${checkOut}`}
                search={search}
                today={today}
              />
            </div>
            <SavedLink />
          </div>
        </header>

        <main className="mx-auto max-w-[90rem] px-4 pb-14 sm:px-8 lg:grid lg:grid-cols-[17rem_1fr] lg:gap-10 lg:pb-20">
          <aside
            aria-label={text.filters.title}
            className="filter-rail sticky top-21 -ml-2 hidden max-h-[calc(100dvh-5.25rem)] overflow-y-auto overscroll-contain pt-6 pr-3 pb-6 pl-2 lg:block"
          >
            <div className="flex min-h-11 items-center justify-between">
              <h2 className="text-2xl font-semibold tracking-tight">{text.filters.title}</h2>
              <ClearFilters />
            </div>
            {results && <FilterPanel counts={results.counts} />}
          </aside>

          <section id="stays" aria-labelledby="stays-title" className="min-w-0 pt-6">
            <ResultsInView query={searchQuery({ ...search, page: 1 })} target="stays" />
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <div>
                <h1
                  id="stays-title"
                  className="text-2xl leading-tight font-bold tracking-tight sm:text-3xl"
                >
                  {results ? heading(search, count) : text.results.headingFailed}
                </h1>
                {dates && count > 0 && (
                  <p className="mt-1 text-leaf">
                    {fill(text.results.free, {
                      dates: stayText(dates, today),
                      guests: guestsText(guests ?? USUAL_GUESTS),
                    })}
                  </p>
                )}
              </div>
              {count > 0 && <SortSelect />}
            </div>
            <ActiveFilters />
            {results && count > 0 && <OfferStrip count={results.counts.offer} />}
            <Results>
              {results === null ? (
                <StaysError />
              ) : count === 0 ? (
                <StaysEmpty search={search} today={today} />
              ) : (
                <>
                  <div className="mt-6 grid gap-7 sm:gap-6">
                    {results.stays.map((stay, index) => (
                      <ListCard key={stay.slug} stay={stay} search={search} eager={index < 2} />
                    ))}
                  </div>
                  {results.stays.length < count && (
                    <div className="mt-8 text-center">
                      <p className="text-leaf">
                        {fill(text.results.shown, { shown: results.stays.length, count })}
                      </p>
                      <ShowMore page={search.page + 1} className={actionClass} />
                    </div>
                  )}
                </>
              )}
            </Results>
          </section>
          {results && <FilterSheet counts={results.counts} total={count} />}
        </main>
        {/* Room for the filter button above the bar on phones. */}
        <div className="bg-mist max-lg:pb-14">
          <SiteFooter today={today} />
        </div>
        <BottomNav here="explore" />
        <p className="sr-only" role="status">
          {results && heading(search, count)}
        </p>
      </FilterProvider>
    </PriceProvider>
  )
}

/** "4 stays in Goa", "2 stays matching “munnar”" or "24 stays in India". */
function heading({ where, city }: Search, count: number): string {
  const { results } = text
  const one = count === 1
  if (where) {
    return fill(one ? results.headingWhereOne : results.headingWhere, { count, where })
  }
  const [only] = city
  if (only && city.length === 1) {
    return fill(one ? results.headingInOne : results.headingIn, { count, where: only })
  }
  return fill(one ? results.headingAllOne : results.headingAll, { count })
}
