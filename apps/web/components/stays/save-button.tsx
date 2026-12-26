'use client'

import { Heart } from 'lucide-react'
import { dropStay, keepStay, type TileStay, useKeptStays } from '@/lib/kept-stays'
import { fill, text } from '@/lib/text'

/** A heart on a photo, or a button with words beside a title. */
export function SaveButton({ stay, words = false }: { stay: TileStay; words?: boolean }) {
  const saved = useKeptStays('saved').some(({ slug }) => slug === stay.slug)
  const heart = (
    <Heart
      key={String(saved)}
      strokeWidth={1.75}
      className={`size-6 ${saved ? 'heart-saved fill-marigold' : words ? '' : 'fill-ink-deep/50'} ${words ? '' : 'text-white drop-shadow'}`}
      aria-hidden="true"
    />
  )
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={fill(text.saved.save, { name: stay.name })}
      onClick={() => (saved ? dropStay('saved', stay.slug) : keepStay('saved', stay))}
      className={
        words
          ? 'inline-flex min-h-11 items-center gap-2 rounded-full px-4 font-medium hover:bg-mist'
          : 'grid size-11 place-items-center rounded-full motion-safe:transition-transform motion-safe:active:scale-85'
      }
    >
      {heart}
      {words && <span aria-hidden="true">{saved ? text.saved.done : text.saved.action}</span>}
    </button>
  )
}
