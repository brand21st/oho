import { text } from '@/lib/text'

export function DemoStrip() {
  return (
    <aside aria-label={text.demoLabel} className="bg-mist px-4 py-1.5 text-center text-sm text-ink">
      {text.demo}
    </aside>
  )
}
