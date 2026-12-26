import { indiaToday } from '@easybook/domain'
import type { Metadata } from 'next'
import { connection } from 'next/server'
import { BrandLink } from '@/components/brand-link'
import { BottomNav } from '@/components/home/bottom-nav'
import { SiteFooter } from '@/components/home/site-footer'
import { PriceProvider } from '@/components/stays/live-price'
import { SavedList } from '@/components/stays/saved-list'
import { text } from '@/lib/text'

export const metadata: Metadata = { title: text.saved.metaTitle, robots: { index: false } }

/** The list lives in the visitor's browser, so there is nothing to load here. */
export default async function SavedPage() {
  await connection() // the footer needs today's date
  return (
    <PriceProvider url="/api/public/stays/prices" idField="slug">
      <div className="flex min-h-dvh flex-col">
        <header className="border-b border-mist bg-white">
          <div className="mx-auto max-w-[90rem] px-4 py-3 sm:px-8">
            <BrandLink />
          </div>
        </header>
        <main className="mx-auto w-full max-w-[90rem] grow px-4 pt-8 pb-12 sm:px-8">
          <h1 className="text-3xl font-semibold tracking-tight">{text.saved.title}</h1>
          <p className="mt-1 text-leaf">{text.saved.note}</p>
          <SavedList />
        </main>
        <SiteFooter today={indiaToday(new Date())} />
      </div>
      <BottomNav here="saved" />
    </PriceProvider>
  )
}
