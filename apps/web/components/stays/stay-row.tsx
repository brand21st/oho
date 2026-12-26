'use client'

import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { type ReactNode, useEffect, useId, useState } from 'react'
import { fill, text } from '@/lib/text'
import { useDragScroll } from '@/lib/use-drag-scroll'

/** A row of small cards that swipes and drags. Its title opens the full list. */
export function StayRow(props: {
  title: string
  note?: string
  href?: string
  children: ReactNode
}) {
  const { title, note, href, children } = props
  const id = useId()
  const drag = useDragScroll<HTMLUListElement>({ paged: false })
  const { ref } = drag
  const [more, setMore] = useState({ back: false, forward: false })

  useEffect(() => {
    const row = ref.current
    if (!row) return
    const look = () => {
      const back = row.scrollLeft > 8
      const forward = row.scrollWidth - row.clientWidth - row.scrollLeft > 8
      setMore((now) => (now.back === back && now.forward === forward ? now : { back, forward }))
    }
    const resized = new ResizeObserver(look)
    resized.observe(row)
    row.addEventListener('scroll', look, { passive: true })
    return () => {
      resized.disconnect()
      row.removeEventListener('scroll', look)
    }
  }, [ref])

  return (
    <section aria-labelledby={id}>
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 id={id} className="text-xl leading-7 font-semibold tracking-tight sm:text-[1.375rem]">
            {href ? (
              <Link href={href} className="group inline-flex min-h-11 items-center gap-2">
                {title}
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-mist motion-safe:transition-transform motion-safe:group-hover:translate-x-1">
                  <ArrowRight className="size-4" aria-hidden="true" />
                </span>
              </Link>
            ) : (
              <span className="inline-flex min-h-11 items-center">{title}</span>
            )}
          </h2>
          {note && <p className="-mt-1.5 text-sm text-leaf">{note}</p>}
        </div>
        {(more.back || more.forward) && (
          <div className="flex pointer-coarse:hidden">
            {([-1, 1] as const).map((direction) => {
              const Icon = direction < 0 ? ChevronLeft : ChevronRight
              return (
                <button
                  key={direction}
                  type="button"
                  aria-label={fill(direction < 0 ? text.rows.back : text.rows.forward, { title })}
                  aria-disabled={!(direction < 0 ? more.back : more.forward)}
                  onClick={() =>
                    ref.current?.scrollBy({ left: direction * ref.current.clientWidth * 0.85 })
                  }
                  className="group grid size-11 place-items-center rounded-full aria-disabled:cursor-default aria-disabled:opacity-35"
                >
                  <span className="grid size-8 place-items-center rounded-full bg-mist group-hover:bg-ink group-hover:text-paper group-aria-disabled:bg-mist group-aria-disabled:text-ink">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </div>
      <ul
        {...drag}
        className="tile-row scroll-row -mx-4 mt-2 scroll-px-4 px-4 pb-2 select-none sm:-mx-8 sm:scroll-px-8 sm:px-8"
      >
        {children}
      </ul>
    </section>
  )
}
