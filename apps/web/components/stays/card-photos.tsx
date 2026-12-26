'use client'

import type { StayPhoto } from '@easybook/contracts'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import { useRef, useState } from 'react'
import { fill, text } from '@/lib/text'

const SIZES = '(min-width: 1280px) 320px, (min-width: 1024px) 31vw, (min-width: 640px) 47vw, 94vw'

/** Swipe or use the arrows. Only the first photo loads until the visitor shows interest. */
export function CardPhotos(props: {
  photos: StayPhoto[]
  name: string
  href: string
  eager: boolean
}) {
  const { photos, name, href, eager } = props
  const row = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const [awake, setAwake] = useState(false)

  const show = (next: number) => row.current?.scrollTo({ left: next * row.current.clientWidth })

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: only decides when to load more photos
    <div
      className="group relative"
      onPointerEnter={() => setAwake(true)}
      onTouchStart={() => setAwake(true)}
      onFocus={() => setAwake(true)}
    >
      <div
        ref={row}
        className="scroll-row aspect-[4/3] rounded-md bg-mist"
        onScroll={(event) => {
          const { scrollLeft, clientWidth } = event.currentTarget
          setIndex(Math.round(scrollLeft / clientWidth))
        }}
      >
        {photos.map((photo, n) =>
          n > 0 && !awake ? (
            <div key={photo.path} className="size-full shrink-0 snap-center" />
          ) : (
            // The heading below is the link people tab to; this repeats it for pointers.
            <Link
              key={photo.path}
              href={href}
              tabIndex={-1}
              prefetch={false}
              className="relative size-full shrink-0 snap-center"
            >
              <Image
                src={photo.path}
                alt={photo.alt}
                fill
                sizes={SIZES}
                preload={n === 0 && eager}
                className="object-cover"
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
        </>
      )}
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
