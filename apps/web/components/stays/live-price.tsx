'use client'

import type { TonightOffer } from '@easybook/contracts'
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react'
import { fill, formatPaise, text } from '@/lib/text'

interface Price {
  fromPaise: number
  tonight: TonightOffer | null
}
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

function usePrice(id: string): Price | 'loading' | undefined {
  const prices = useContext(PricesContext)
  if (typeof prices === 'string') return prices === 'loading' ? prices : undefined
  return prices.get(id)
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

/** Names the offer at once, then adds how much it saves when the prices arrive. */
export function OfferBadge({ id }: { id: string }) {
  const price = usePrice(id)
  const tonight = typeof price === 'object' ? price.tonight : null
  return (
    <span className="photo-badge bg-ink text-paper">
      {tonight
        ? fill(text.price.percentOff, {
            percent: Math.floor(((tonight.usualPaise - tonight.paise) * 100) / tonight.usualPaise),
          })
        : text.price.offer}
    </span>
  )
}
