'use client'

import type { StayCard } from '@easybook/contracts'
import { ArrowRight } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { type PointerEvent, useRef, useState } from 'react'
import { placeText } from '@/lib/stay-text'
import { text } from '@/lib/text'
import { LivePrice } from './live-price'

const REST = [
  'none',
  'translate(1.5rem, -0.75rem) rotate(4deg) scale(0.96)',
  'translate(2.75rem, -1.25rem) rotate(8deg) scale(0.92)',
]

/** A pile of photos to flick through, like prints on a reception desk. */
export function HeroStack({ stays }: { stays: StayCard[] }) {
  const [top, setTop] = useState(0)
  const start = useRef<number | null>(null)
  const moved = useRef(0)
  const card = useRef<HTMLDivElement>(null)

  async function next(from = 0) {
    const element = card.current
    if (!element) return
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const side = from < 0 ? -1 : 1
      const end = { translate: `${side * 90}% 0`, rotate: `${side * 9}deg` }
      const leave = element.animate(
        [{ translate: `${from}px 0`, rotate: `${from / 30}deg` }, end],
        {
          duration: 220,
          easing: 'ease-in',
        },
      )
      await leave.finished.catch(() => {})
      Object.assign(element.style, end)
      element.getBoundingClientRect() // so the way back starts from here
    }
    element.style.translate = ''
    element.style.rotate = ''
    setTop((now) => (now + 1) % stays.length)
  }

  function release(event: PointerEvent<HTMLDivElement>) {
    if (start.current === null) return
    start.current = null
    const { style } = event.currentTarget
    style.transition = ''
    if (Math.abs(moved.current) > 80) next(moved.current)
    else {
      style.translate = ''
      style.rotate = ''
    }
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields
    <div role="group" aria-label={text.home.stack} className="relative mr-28 max-lg:hidden">
      <div className="relative aspect-[4/3]">
        {stays.map((stay, n) => {
          const depth = (n - top + stays.length) % stays.length
          const [cover] = stay.photos
          return (
            // biome-ignore lint/a11y/noStaticElementInteractions: the button does the same by keyboard
            <div
              key={stay.slug}
              ref={depth === 0 ? card : undefined}
              inert={depth !== 0}
              className="stack-card absolute inset-0 touch-pan-y select-none"
              style={{
                transform: REST[Math.min(depth, 2)],
                zIndex: stays.length - depth,
                opacity: depth > 2 ? 0 : 1,
              }}
              onDragStart={(event) => event.preventDefault()}
              onPointerDown={(event) => {
                start.current = event.clientX
                moved.current = 0
              }}
              onPointerMove={(event) => {
                if (start.current === null) return
                moved.current = event.clientX - start.current
                if (Math.abs(moved.current) < 6) return
                const { style } = event.currentTarget
                event.currentTarget.setPointerCapture(event.pointerId)
                style.transition = 'none'
                style.translate = `${moved.current}px 0`
                style.rotate = `${moved.current / 30}deg`
              }}
              onPointerUp={release}
              onPointerCancel={release}
              onClickCapture={(event) => {
                if (Math.abs(moved.current) < 6) return
                event.preventDefault()
                event.stopPropagation()
              }}
            >
              <Link
                href={`/stays/${stay.slug}`}
                prefetch={false}
                className="absolute inset-0 overflow-hidden rounded-lg bg-ink-deep shadow-[0_18px_40px_-16px_rgb(0_0_0/0.6)]"
              >
                {cover && (
                  <Image src={cover.path} alt="" fill sizes="420px" className="object-cover" />
                )}
                <span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-ink-deep to-transparent px-5 pt-20 pb-4">
                  <span className="block font-display text-2xl font-semibold">{stay.name}</span>
                  <span className="block">{placeText(stay)}</span>
                </span>
              </Link>
              <div className="pointer-events-none absolute top-4 -left-1.5">
                <LivePrice id={stay.slug} />
              </div>
            </div>
          )
        })}
      </div>
      <button
        type="button"
        aria-label={text.home.stackNext}
        onClick={() => next()}
        className="absolute -right-28 bottom-0 grid size-12 place-items-center rounded-full bg-marigold text-ink-deep motion-safe:transition-transform motion-safe:active:scale-90"
      >
        <ArrowRight className="size-5" aria-hidden="true" />
      </button>
    </div>
  )
}
