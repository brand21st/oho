'use client'

import type { StayPhoto } from '@easybook/contracts'
import { X } from 'lucide-react'
import Image from 'next/image'
import { useId, useRef, useState, ViewTransition } from 'react'
import { fill, text } from '@/lib/text'

/** One large photo with two beside it, and a full-screen view of all of them. */
export function Gallery(props: { photos: StayPhoto[]; name: string; slug: string }) {
  const { photos, name, slug } = props
  const viewer = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [opened, setOpened] = useState(false)
  const [main, ...rest] = photos
  if (!main) return null

  return (
    <div className="relative mt-6">
      <div className="grid gap-2 sm:grid-cols-[2fr_1fr]">
        {/* The photo of the card that was clicked grows into this one. */}
        <ViewTransition name={`stay-${slug}`} share="stay-photo" default="none">
          <div className="relative aspect-[3/2] overflow-hidden rounded-md bg-mist">
            <Image
              src={main.path}
              alt={main.alt}
              fill
              preload
              sizes="(min-width: 1216px) 768px, (min-width: 640px) 64vw, 94vw"
              className="object-cover"
            />
          </div>
        </ViewTransition>
        <div className="grid gap-2 max-sm:hidden">
          {rest.slice(0, 2).map((photo) => (
            <div key={photo.path} className="relative overflow-hidden rounded-md bg-mist">
              <Image
                src={photo.path}
                alt={photo.alt}
                fill
                sizes="(min-width: 1216px) 384px, 32vw"
                className="object-cover"
              />
            </div>
          ))}
        </div>
      </div>
      <button
        type="button"
        onClick={() => {
          setOpened(true)
          viewer.current?.showModal()
        }}
        className="absolute right-3 bottom-3 min-h-11 rounded-md bg-white px-4 font-semibold hover:bg-mist"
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
                className="w-full rounded-md"
              />
            ))}
        </div>
      </dialog>
    </div>
  )
}
