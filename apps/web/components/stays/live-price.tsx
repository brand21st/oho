'use client'

import { createContext, type ReactNode, useContext, useEffect, useState } from 'react'
import { fill, formatPaise, text } from '@/lib/text'

type Prices = Map<string, number> | 'loading' | 'failed'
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
        const rows = (await response.json()) as ({ fromPaise: number } & Record<string, string>)[]
        setPrices(new Map(rows.map((row) => [row[idField] ?? '', row.fromPaise])))
      })
      .catch(() => {
        if (!request.signal.aborted) setPrices('failed')
      })
    return () => request.abort()
  }, [url, idField])

  return <PricesContext value={prices}>{children}</PricesContext>
}

export function LivePrice({ id }: { id: string }) {
  const prices = useContext(PricesContext)
  if (prices === 'loading') {
    return (
      <span className="key-tag opacity-60">
        <span className="sr-only">{text.price.loading}</span>
        <span className="h-2 w-28 rounded-full bg-ink-deep/30" aria-hidden="true" />
      </span>
    )
  }
  const paise = prices === 'failed' ? undefined : prices.get(id)
  if (paise === undefined) return <span className="key-tag">{text.price.failed}</span>
  return (
    <span className="key-tag key-tag-hung">
      {fill(text.price.from, { price: formatPaise(paise) })}
    </span>
  )
}
