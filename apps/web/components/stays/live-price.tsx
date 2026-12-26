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

function usePrice(id: string): Price | 'loading' | undefined {
  const prices = useContext(PricesContext)
  if (typeof prices === 'string') return prices === 'loading' ? prices : undefined
  return prices.get(id)
}

/** The lower price and the usual one, for the chosen dates or for tonight. */
function offerOf({ dated, tonight }: Price): TonightOffer | null {
  if (!dated) return tonight
  const { perNightPaise, usualPerNightPaise } = dated
  return usualPerNightPaise === null
    ? null
    : { paise: perNightPaise, usualPaise: usualPerNightPaise }
}

/** Tonight's offer beside the usual price, or the lowest price of the next 60 days. */
export function LivePrice({ id, sayTonight = false }: { id: string; sayTonight?: boolean }) {
  const price = usePrice(id)
  if (price === 'loading') {
    return (
      <span className="key-tag opacity-60">
        <span className="sr-only">{text.price.loading}</span>
        <span className="h-2 w-28 rounded-full bg-ink-deep/30" aria-hidden="true" />
      </span>
    )
  }
  if (!price) return <span className="key-tag">{text.price.failed}</span>
  if (price.dated) return <DatedPriceTag price={price} dated={price.dated} />
  const { tonight } = price
  if (!tonight) {
    return (
      <span className="key-tag key-tag-hung">
        {fill(text.price.from, { price: formatPaise(price.fromPaise) })}
      </span>
    )
  }
  return (
    <span className="key-tag key-tag-hung gap-1.5">
      <span>
        <span className={sayTonight ? '' : 'sr-only'}>{text.price.tonight} </span>
        {formatPaise(tonight.paise)}
      </span>
      <span className="sr-only">{text.price.usually}</span>
      <s className="price-struck font-medium">{formatPaise(tonight.usualPaise)}</s>
      <span>{text.price.taxes}</span>
    </span>
  )
}

/** A room on the chosen dates: its price per night and in total, or why it cannot be had. */
function DatedPriceTag({ price, dated }: { price: Price; dated: NonNullable<Price['dated']> }) {
  const { unavailable } = price
  if (unavailable) {
    return (
      <p className="font-medium text-leaf">
        {fill(text.price[unavailable.reason], { count: unavailable.minNights })}
      </p>
    )
  }
  const offer = offerOf(price)
  return (
    <div className="flex flex-col items-start gap-1.5 sm:items-end">
      <span className="key-tag key-tag-hung gap-1.5">
        {fill(text.price.perNight, { price: formatPaise(dated.perNightPaise) })}
      </span>
      <p className="text-sm text-leaf tabular-nums">
        {offer && (
          <>
            <span className="sr-only">{text.price.usually} </span>
            <s className="price-struck">{formatPaise(offer.usualPaise)}</s>{' '}
          </>
        )}
        {fill(text.price.noteStay, {
          price: formatPaise(dated.totalPaise),
          nights: nightsText(dated.nights),
        })}
      </p>
    </div>
  )
}

/**
 * The price in the results: large, with the usual price and the saving beside it. The note is there
 * from the start, so nothing moves when the price arrives.
 */
export function ListPrice(props: { id: string; hasOffer: boolean; dated: boolean }) {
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
            <span className="self-center rounded-sm bg-marigold px-2 py-0.5 text-sm font-semibold text-ink-deep">
              {fill(text.price.off, { percent: percentOff(offer) })}
            </span>
          </>
        )}
      </p>
      <p className="text-sm text-leaf tabular-nums">{note}</p>
    </div>
  )
}

const percentOff = ({ paise, usualPaise }: TonightOffer) =>
  Math.floor(((usualPaise - paise) * 100) / usualPaise)

/** Names the offer at once, then adds how much it saves when the prices arrive. */
export function OfferBadge({ id }: { id: string }) {
  const price = usePrice(id)
  const tonight = typeof price === 'object' ? price.tonight : null
  return (
    <span className="photo-badge bg-ink text-paper">
      {tonight
        ? fill(text.price.percentOff, {
            percent: percentOff(tonight),
          })
        : text.price.offer}
    </span>
  )
}
