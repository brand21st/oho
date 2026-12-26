'use client'

import { ArrowLeft, ArrowRight } from 'lucide-react'
import { type ReactNode, useId, useState } from 'react'
import { fill, text } from '@/lib/text'
import { useDragScroll } from '@/lib/use-drag-scroll'

/** A titled row of cards that swipes, drags and has arrows. */
export function StayRow(props: { title: string; note: string; children: ReactNode }) {
  const { title, note, children } = props
  const id = useId()
  const drag = useDragScroll<HTMLDivElement>({ paged: false })
  const { ref } = drag
  const [edge, setEdge] = useState<'start' | 'middle' | 'end'>('start')
  const move = (direction: number) =>
    ref.current?.scrollBy({ left: direction * ref.current.clientWidth * 0.8 })

  return (
    <section aria-labelledby={id}>
      <div className="flex items-end justify-between gap-6">
        <div>
          <h2 id={id} className="text-3xl font-semibold tracking-tight sm:text-4xl">
            {title}
          </h2>
          <p className="mt-1 max-w-[60ch] opacity-80">{note}</p>
        </div>
        <div className="flex gap-2 pointer-coarse:hidden">
          {([-1, 1] as const).map((direction) => {
            const Icon = direction < 0 ? ArrowLeft : ArrowRight
            const off = edge === (direction < 0 ? 'start' : 'end')
            return (
              <button
                key={direction}
                type="button"
                aria-label={fill(direction < 0 ? text.rows.back : text.rows.forward, { title })}
                aria-disabled={off}
                onClick={() => move(direction)}
                className="grid size-11 place-items-center rounded-full border border-current motion-safe:transition motion-safe:active:scale-90 aria-disabled:cursor-default aria-disabled:opacity-35"
              >
                <Icon className="size-5" aria-hidden="true" />
              </button>
            )
          })}
        </div>
      </div>
      <div
        {...drag}
        onScroll={({ currentTarget: row }) => {
          const left = row.scrollWidth - row.clientWidth - row.scrollLeft
          setEdge(row.scrollLeft < 8 ? 'start' : left < 8 ? 'end' : 'middle')
        }}
        className="scroll-row -mx-4 mt-6 scroll-px-4 gap-5 px-4 pb-1 select-none sm:-mx-8 sm:scroll-px-8 sm:px-8"
      >
        {children}
      </div>
    </section>
  )
}
