import type { StayPhoto } from '@easybook/contracts'
import Image from 'next/image'
import Link from 'next/link'
import { ViewTransition } from 'react'
import { fill, text } from '@/lib/text'

/**
 * One block with a large photo and small ones beside it. Phones swipe through them instead. Each one
 * leads to its place on the page with all photos, at `href`.
 */
export function Gallery(props: { photos: StayPhoto[]; slug: string; href: string }) {
  const { photos, slug, href } = props
  const [main, ...rest] = photos
  if (!main) return null

  // As many small photos as fill the space beside the large one.
  const beside = rest.length >= 4 ? 4 : Math.min(rest.length, 2)

  return (
    <div className="relative mt-4 max-sm:-mx-4 sm:mt-5">
      <div
        className={`scroll-row overflow-hidden max-sm:overflow-x-auto sm:grid sm:aspect-[5/2] sm:grid-rows-2 sm:gap-2 sm:rounded-[1.25rem] ${beside === 4 ? 'sm:grid-cols-4' : beside ? 'sm:grid-cols-3' : ''}`}
      >
        {/* The photo of the card that was clicked grows into this one. */}
        <ViewTransition name={`stay-${slug}`} share="stay-photo" default="none">
          <Link
            href={`${href}#photo-0`}
            className={`photo-button row-span-2 ${beside ? 'sm:col-span-2' : ''}`}
          >
            <Image
              src={main.path}
              alt={main.alt}
              fill
              preload
              sizes="(min-width: 1216px) 576px, (min-width: 640px) 50vw, 100vw"
              className="object-cover"
            />
          </Link>
        </ViewTransition>
        {rest.map((photo, n) => (
          <Link
            key={photo.path}
            href={`${href}#photo-${n + 1}`}
            prefetch={false}
            className={`photo-button ${n >= beside ? 'sm:hidden' : beside === 1 ? 'row-span-2' : ''}`}
          >
            <Image
              src={photo.path}
              alt={photo.alt}
              fill
              sizes="(min-width: 1216px) 288px, (min-width: 640px) 25vw, 100vw"
              className="object-cover"
            />
          </Link>
        ))}
      </div>
      <Link
        href={href}
        className="absolute right-3 bottom-3 inline-flex min-h-11 items-center rounded-full bg-white px-4 text-sm font-semibold shadow-sm hover:bg-mist"
      >
        {fill(text.stay.photos, { count: photos.length })}
      </Link>
    </div>
  )
}
