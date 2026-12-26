'use client'

import type { StayPhoto } from '@easybook/contracts'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { fill, text } from '@/lib/text'
import { useDragScroll } from '@/lib/use-drag-scroll'

const WIDE_SIZES = '(min-width: 1280px) 350px, (min-width: 640px) 272px, 94vw'
const SIZES = '(min-width: 1280px) 320px, (min-width: 1024px) 31vw, (min-width: 640px) 47vw, 94vw'

const THUMBS = 5

/**
 * Swipe, drag or use the arrows. The second photo loads once the card is on screen, so the first
 * swipe is never empty; the others wait until the visitor shows interest.
 */
export function CardPhotos(props: {
  photos: StayPhoto[]
  name: string
  href: string
  eager: boolean
  /** The results page: a strip of small photos beside the large one on wide screens. */
  wide?: boolean
}) {
  const { photos, name, href, eager, wide = false } = props
  const drag = useDragScroll<HTMLDivElement>({ paged: true })
  const { ref } = drag
  const [index, setIndex] = useState(0)
  const [ready, setReady] = useState(1)

  const loadAll = () => setReady(photos.length)
  const show = (next: number) => ref.current?.scrollTo({ left: next * ref.current.clientWidth })

  useEffect(() => {
    if (!ref.current) return
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return
        setReady((count) => Math.max(count, 2))
        seen.disconnect()
      },
      { threshold: 0.6 },
    )
    seen.observe(ref.current)
    return () => seen.disconnect()
  }, [ref])

  const viewer = (
    // biome-ignore lint/a11y/noStaticElementInteractions: only decides when to load more photos
    <div
      className={`group relative ${wide ? 'h-full min-w-0 grow' : ''}`}
      onPointerEnter={loadAll}
      onTouchStart={loadAll}
      onFocus={loadAll}
    >
      <div
        {...drag}
        className={`scroll-row bg-mist ${wide ? 'aspect-[4/3] sm:aspect-auto sm:h-full sm:min-h-64' : 'aspect-[4/3] rounded-md'} select-none pointer-fine:cursor-grab pointer-fine:active:cursor-grabbing`}
        onScroll={(event) => {
          const { scrollLeft, clientWidth } = event.currentTarget
          setIndex(Math.round(scrollLeft / clientWidth))
        }}
      >
        {photos.map((photo, n) =>
          n >= ready ? (
            <div key={photo.path} className="size-full shrink-0 snap-center" />
          ) : (
            // The heading below is the link people tab to; this repeats it for pointers.
            <Link
              key={photo.path}
              href={href}
              tabIndex={-1}
              prefetch={false}
              className="relative size-full shrink-0 snap-center snap-always overflow-hidden"
            >
              <Image
                src={photo.path}
                alt={photo.alt}
                fill
                sizes={wide ? WIDE_SIZES : SIZES}
                preload={n === 0 && eager}
                className="photo-settle object-cover"
              />
            </Link>
          ),
        )}
      </div>
      {photos.length > 1 && (
        <>
          <Arrow
            label={fill(text.card.previous, { name })}
            side="left"
            disabled={index === 0}
            onClick={() => show(index - 1)}
          />
          <Arrow
            label={fill(text.card.next, { name })}
            side="right"
            disabled={index === photos.length - 1}
            onClick={() => show(index + 1)}
          />
          <div
            className="pointer-events-none absolute top-3 right-3 flex gap-1 rounded-full bg-ink-deep/60 p-1.5"
            aria-hidden="true"
          >
            {photos.map((photo, n) => (
              <span
                key={photo.path}
                className={`h-1.5 rounded-full bg-white motion-safe:transition-[width,opacity] motion-safe:duration-300 ${n === index ? 'w-4' : 'w-1.5 opacity-60'}`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  )
  if (!wide || photos.length < 2) return viewer
  return (
    <div className="flex h-full gap-0.5">
      {viewer}
      {/* A shortcut for the mouse; the arrows do the same from the keyboard. */}
      <div className="grid w-20 shrink-0 auto-rows-fr gap-0.5 max-xl:hidden" aria-hidden="true">
        {photos.slice(0, THUMBS).map((photo, n) => (
          <button
            key={photo.path}
            type="button"
            tabIndex={-1}
            onPointerEnter={loadAll}
            onClick={() => show(n)}
            className="relative overflow-hidden bg-mist"
          >
            <Image
              src={photo.path}
              alt={photo.alt}
              fill
              sizes="80px"
              className={`object-cover motion-safe:transition-opacity ${n === index ? '' : 'opacity-60 hover:opacity-100'}`}
            />
          </button>
        ))}
      </div>
    </div>
  )
}

function Arrow(props: {
  label: string
  side: 'left' | 'right'
  disabled: boolean
  onClick: () => void
}) {
  const Icon = props.side === 'left' ? ChevronLeft : ChevronRight
  return (
    <button
      type="button"
      aria-label={props.label}
      aria-disabled={props.disabled}
      onClick={() => !props.disabled && props.onClick()}
      className={`absolute top-1/2 grid size-11 -translate-y-1/2 place-items-center opacity-0 motion-safe:transition-opacity group-hover:opacity-100 focus-visible:opacity-100 aria-disabled:pointer-events-none aria-disabled:opacity-0 pointer-coarse:hidden ${props.side === 'left' ? 'left-1' : 'right-1'}`}
    >
      <span className="grid size-8 place-items-center rounded-full bg-white shadow">
        <Icon className="size-5" aria-hidden="true" />
      </span>
    </button>
  )
}
