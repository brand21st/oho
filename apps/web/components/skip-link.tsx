import { text } from '@/lib/text'

export function SkipLink() {
  return (
    <a
      href="#stays"
      className="sr-only z-30 rounded bg-marigold px-4 py-3 font-semibold text-ink-deep focus:not-sr-only focus:absolute focus:top-2 focus:left-2"
    >
      {text.skip}
    </a>
  )
}
