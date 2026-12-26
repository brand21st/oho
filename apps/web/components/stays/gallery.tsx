'use client'

import type { StayPhoto } from '@easybook/contracts'
import { X } from 'lucide-react'
import Image from 'next/image'
import { useId, useRef, useState, ViewTransition } from 'react'
import { flushSync } from 'react-dom'
import { fill, text } from '@/lib/text'

/**
 * One block with a large photo and small ones beside it. Phones swipe through them instead. A button
 * opens all of them full screen.
 */
export function Gallery(props: { photos: StayPhoto[]; name: string; slug: string }) {
  const { photos, name, slug } = props
  const viewer = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [opened, setOpened] = useState(false)
  const [main, ...rest] = photos
  if (!main) return null

  function open(photo: number) {
    flushSync(() => setOpened(true))
    viewer.current?.showModal()
    viewer.current?.querySelectorAll('img')[photo]?.scrollIntoView({ block: 'center' })
  }

  // As many small photos as fill the space beside the large one.
  const beside = rest.length >= 4 ? 4 : Math.min(rest.length, 2)

  return (
    <div className="relative mt-4 max-sm:-mx-4 sm:mt-5">
      <div
        className={`scroll-row overflow-hidden max-sm:overflow-x-auto sm:grid sm:aspect-[5/2] sm:grid-rows-2 sm:gap-2 sm:rounded-[1.25rem] ${beside === 4 ? 'sm:grid-cols-4' : beside ? 'sm:grid-cols-3' : ''}`}
      >
        {/* The photo of the card that was clicked grows into this one. */}
        <ViewTransition name={`stay-${slug}`} share="stay-photo" default="none">
          <button
            type="button"
            onClick={() => open(0)}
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
          </button>
        </ViewTransition>
        {rest.map((photo, n) => (
          <button
            key={photo.path}
            type="button"
            onClick={() => open(n + 1)}
            className={`photo-button ${n >= beside ? 'sm:hidden' : beside === 1 ? 'row-span-2' : ''}`}
          >
            <Image
              src={photo.path}
              alt={photo.alt}
              fill
              sizes="(min-width: 1216px) 288px, (min-width: 640px) 25vw, 100vw"
              className="object-cover"
            />
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => open(0)}
        className="absolute right-3 bottom-3 min-h-11 rounded-full bg-white px-4 text-sm font-semibold shadow-sm hover:bg-mist"
      >
        {fill(text.stay.photos, { count: photos.length })}
      </button>

      <dialog
        ref={viewer}
        aria-labelledby={titleId}
        className="m-0 size-full max-h-none max-w-none bg-paper text-ink backdrop:bg-ink-deep/70"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between bg-paper px-4 py-3 sm:px-8">
          <h2 id={titleId} className="text-xl font-semibold tracking-tight">
            {fill(text.stay.photosTitle, { name })}
          </h2>
          <button
            type="button"
            aria-label={text.stay.closePhotos}
            onClick={() => viewer.current?.close()}
            className="grid size-11 place-items-center rounded-full hover:bg-mist"
          >
            <X className="size-6" aria-hidden="true" />
          </button>
        </div>
        <div className="mx-auto grid max-w-4xl gap-4 px-4 pb-10 sm:px-8">
          {opened &&
            photos.map((photo) => (
              <Image
                key={photo.path}
                src={photo.path}
                alt={photo.alt}
                width={photo.width}
                height={photo.height}
                sizes="(min-width: 896px) 832px, 94vw"
                className="w-full rounded-[1.25rem]"
              />
            ))}
        </div>
      </dialog>
    </div>
  )
}
