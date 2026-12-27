'use client'

import type { RoomPrice, StayPrice, TonightOffer } from '@easybook/contracts'
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react'
import { nightsText } from '@/lib/dates'
import { fill, formatPaise, text } from '@/lib/text'

type Price = Omit<StayPrice, 'slug'> & Partial<Pick<RoomPrice, 'unavailable'>>
type Prices = Map<string, Price> | 'loading' | 'failed'
const PricesContext = createContext<Prices>('loading')

/** Loads the prices for a whole list in one request. Prices are never part of the page's HTML. */
export function PriceProvider(props: {
  url: string
  idField: 'slug' | 'listingId'
  children: ReactNode
}) {
  const { url, idField, children } = props
  const [prices, setPrices] = useState<Prices>('loading')

  useEffect(() => {
    const request = new AbortController()
    setPrices('loading')
    fetch(url, { signal: request.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Prices answered ${response.status}`)
        const rows = (await response.json()) as (Price & { slug?: string; listingId?: string })[]
        setPrices(new Map(rows.map((row) => [row[idField] ?? '', row])))
      })
      .catch(() => {
        if (!request.signal.aborted) setPrices('failed')
      })
    return () => request.abort()
  }, [url, idField])

  return <PricesContext value={prices}>{children}</PricesContext>
}

export const usePrices = () => useContext(PricesContext)

export function usePrice(id: string): Price | 'loading' | undefined {
  const prices = useContext(PricesContext)
  if (typeof prices === 'string') return prices === 'loading' ? prices : undefined
  return prices.get(id)
}

/** The lower price and the usual one, for the chosen dates or for tonight. */
export function offerOf({ dated, tonight }: Price): TonightOffer | null {
  if (!dated) return tonight
  const { perNightPaise, usualPerNightPaise } = dated
  return usualPerNightPaise === null
    ? null
    : { paise: perNightPaise, usualPaise: usualPerNightPaise }
}

/** What one room costs, or why it cannot be had on the chosen dates. */
export function RoomRate({ id, dated }: { id: string; dated: boolean }) {
  const price = usePrice(id)
  const unavailable = typeof price === 'object' && price.unavailable
  if (!unavailable) return <ListPrice id={id} dated={dated} />
  return (
    <p className="basis-56 font-medium text-leaf">
      {fill(text.price[unavailable.reason], { count: unavailable.minNights })}
    </p>
  )
}

/** The lowest price among the rooms that can be had. */
export function LowestPrice({ dated }: { dated: boolean }) {
  const prices = usePrices()
  if (typeof prices === 'string') return <ListPrice id="" dated={dated} />
  const nightly = (price: Price) => offerOf(price)?.paise ?? price.fromPaise
  const [lowest] = [...prices]
    .filter(([, price]) => !price.unavailable)
    .sort(([, a], [, b]) => nightly(a) - nightly(b))
  if (lowest) return <ListPrice id={lowest[0]} dated={dated} />
  return <p className="font-medium">{prices.size > 0 ? text.stay.noRoom : text.price.failed}</p>
}

/**
 * The price of a stay or room: large, with the usual price and the saving beside it. The note is there
 * from the start, so nothing moves when the price arrives.
 */
export function ListPrice(props: { id: string; hasOffer?: boolean; dated: boolean }) {
  const { id, hasOffer, dated: hasDates } = props
  const price = usePrice(id)
  if (!price) return <p className="text-leaf">{text.price.failed}</p>
  const loaded = price === 'loading' ? null : price
  const offer = loaded && offerOf(loaded)
  const dated = loaded?.dated
  const note = dated
    ? fill(text.price.noteNight, {
        price: formatPaise(dated.totalPaise),
        nights: nightsText(dated.nights),
      })
    : hasDates
      ? text.price.noteNightLoading
      : (loaded ? offer : hasOffer)
        ? text.price.noteTonight
        : text.price.noteFrom
  return (
    <div className="min-w-0 basis-56 grow">
      <p className="flex h-9 items-baseline gap-x-2.5 whitespace-nowrap tabular-nums">
        {loaded ? (
          <span className="font-display text-[1.75rem] leading-9 font-bold tracking-tight">
            {offer || dated
              ? formatPaise(offer?.paise ?? loaded.fromPaise)
              : fill(text.price.fromShort, { price: formatPaise(loaded.fromPaise) })}
          </span>
        ) : (
          <span
            role="img"
            aria-label={text.price.loading}
            className="h-6 w-32 self-center rounded-sm bg-mist motion-safe:animate-pulse"
          />
        )}
        {offer && (
          <>
            <span className="sr-only">{text.price.usually}</span>
            <s className="price-struck text-leaf">{formatPaise(offer.usualPaise)}</s>
            <span className="saving self-center rounded-full bg-marigold px-2.5 py-0.5 text-sm font-semibold text-ink-deep">
              {fill(text.price.off, { percent: percentOff(offer) })}
            </span>
          </>
        )}
      </p>
      <p className="text-sm text-leaf tabular-nums">{note}</p>
    </div>
  )
}

export const percentOff = ({ paise, usualPaise }: TonightOffer) =>
  Math.floor(((usualPaise - paise) * 100) / usualPaise)
