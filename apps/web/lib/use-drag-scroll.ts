import { type PointerEvent, type MouseEvent as ReactMouseEvent, useRef } from 'react'

const CLICK_LIMIT = 6 // pixels a mouse may move and still count as a click

/**
 * Lets a mouse drag a sideways-scrolling element, as a finger already can. With `paged` a drag
 * moves one page; otherwise the row keeps gliding in the direction it was thrown.
 */
export function useDragScroll<T extends HTMLElement>({ paged }: { paged: boolean }) {
  const ref = useRef<T>(null)
  const drag = useRef<{ x: number; left: number; lastX: number; speed: number } | null>(null)
  const moved = useRef(false)

  function release() {
    const element = ref.current
    const { current: end } = drag
    drag.current = null
    if (!element || !end || !moved.current) return
    const distance = end.lastX - end.x
    const page = element.clientWidth
    const left = paged
      ? Math.round(end.left / page - (Math.abs(distance) > 40 ? Math.sign(distance) : 0)) * page
      : element.scrollLeft - end.speed * 12
    // Snapping comes back only after the glide; turning it on at once would make the row jump.
    const settle = () => {
      if (!drag.current) element.style.scrollSnapType = ''
    }
    element.style.scrollBehavior = ''
    element.scrollTo({ left })
    element.addEventListener('scrollend', settle, { once: true })
    setTimeout(settle, 700)
  }

  return {
    ref,
    onPointerDown(event: PointerEvent) {
      moved.current = false
      if (event.pointerType !== 'mouse' || event.button !== 0 || !ref.current) return
      drag.current = {
        x: event.clientX,
        lastX: event.clientX,
        left: ref.current.scrollLeft,
        speed: 0,
      }
    },
    onPointerMove(event: PointerEvent) {
      const { current: now } = drag
      const element = ref.current
      if (!now || !element) return
      if (!moved.current) {
        if (Math.abs(event.clientX - now.x) < CLICK_LIMIT) return
        moved.current = true
        element.setPointerCapture(event.pointerId)
        element.style.scrollSnapType = 'none'
        element.style.scrollBehavior = 'auto'
      }
      now.speed = event.clientX - now.lastX
      now.lastX = event.clientX
      element.scrollLeft = now.left - (event.clientX - now.x)
    },
    onPointerUp: release,
    onPointerCancel: release,
    onDragStart: (event: { preventDefault(): void }) => event.preventDefault(),
    /** The end of a drag is not a click on the link under the mouse. */
    onClickCapture(event: ReactMouseEvent) {
      if (!moved.current) return
      moved.current = false
      event.preventDefault()
      event.stopPropagation()
    },
  }
}
