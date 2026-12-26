'use client'

import { useEffect, useRef, useState } from 'react'
import { fill, formatRupees, text } from '@/lib/text'
import { useFilters } from './filter-context'
import { usePrices } from './live-price'

const STEP = 500
const BARS = 16
const WAIT = 350 // milliseconds after the last move before the stays reload

/** Two handles under a small chart of how many stays cost what. */
export function PriceFilter() {
  const prices = usePrices()
  const { search, apply } = useFilters()
  const [draft, setDraft] = useState<[number, number] | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  if (prices === 'failed') return <p className="mt-1 text-leaf">{text.price.failed}</p>
  const rupees =
    prices === 'loading'
      ? []
      : [...prices.values()].map((price) => (price.tonight?.paise ?? price.fromPaise) / 100)
  // The space is kept while prices load, so the filters below do not move.
  if (rupees.length === 0) return <div className="h-34" />

  const lowest = Math.floor(Math.min(...rupees) / STEP) * STEP
  const highest = Math.max(Math.ceil(Math.max(...rupees) / STEP) * STEP, lowest + STEP)
  const within = (value: number) => Math.min(Math.max(value, lowest), highest)
  const [min, max] = draft ?? [within(search.min ?? lowest), within(search.max ?? highest)]

  const width = (highest - lowest) / BARS
  const bars = Array.from({ length: BARS }, (_, n) => {
    const from = lowest + n * width
    const last = n === BARS - 1
    return {
      from,
      count: rupees.filter((r) => r >= from && (last || r < from + width)).length,
      chosen: from + width > min && from < max,
    }
  })
  const tallest = Math.max(...bars.map((bar) => bar.count))

  function move(next: [number, number]) {
    setDraft(next)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      setDraft(null)
      apply({
        min: next[0] <= lowest ? null : next[0],
        max: next[1] >= highest ? null : next[1],
      })
    }, WAIT)
  }
  const percent = (value: number) => ((value - lowest) / (highest - lowest)) * 100

  return (
    <div className="h-34">
      <div className="mx-2.5 flex h-12 items-end gap-0.5" aria-hidden="true">
        {bars.map((bar) => (
          <span
            key={bar.from}
            style={{ height: `${(bar.count / tallest) * 100}%` }}
            className={`grow rounded-t-[2px] motion-safe:transition-colors ${bar.chosen ? 'bg-marigold' : 'bg-mist'}`}
          />
        ))}
      </div>
      <div className="relative h-6">
        <span className="absolute inset-x-2.5 top-0 h-1 bg-mist" aria-hidden="true">
          <span
            className="absolute inset-y-0 bg-ink"
            style={{ left: `${percent(min)}%`, right: `${100 - percent(max)}%` }}
          />
        </span>
        {(['min', 'max'] as const).map((end) => {
          const value = end === 'min' ? min : max
          return (
            <input
              key={end}
              type="range"
              min={lowest}
              max={highest}
              step={STEP}
              value={value}
              aria-label={text.filters[end]}
              aria-valuetext={formatRupees(value)}
              onChange={(event) => {
                const next = Number(event.target.value)
                move(
                  end === 'min'
                    ? [Math.min(next, max - STEP), max]
                    : [min, Math.max(next, min + STEP)],
                )
              }}
              // At the far right the lower handle would be stuck under the upper one.
              className={`range-end ${end === 'min' && min > (lowest + highest) / 2 ? 'z-10' : ''}`}
            />
          )
        })}
      </div>
      <p className="font-medium tabular-nums">
        {fill(text.filters.range, { min: formatRupees(min), max: formatRupees(max) })}
      </p>
      <p className="text-sm text-leaf">
        {search.checkIn ? text.filters.priceNoteDates : text.filters.priceNote}
      </p>
    </div>
  )
}
