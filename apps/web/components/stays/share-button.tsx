'use client'

import { Share } from 'lucide-react'
import { useState } from 'react'
import { text } from '@/lib/text'

/** Opens the phone's own share sheet, or copies the link where there is none. */
export function ShareButton({ path, title }: { path: string; title: string }) {
  const [copied, setCopied] = useState(false)

  async function share() {
    const url = new URL(path, location.origin).toString()
    try {
      if (navigator.share) return await navigator.share({ title, url })
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 3000)
    } catch {} // the visitor closed the sheet, or the browser refused
  }
  return (
    <>
      <span role="status" className="text-sm text-leaf">
        {copied && text.stay.shared}
      </span>
      <button
        type="button"
        aria-label={text.stay.share}
        onClick={share}
        className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full px-3 font-medium hover:bg-mist sm:px-4"
      >
        <Share strokeWidth={1.75} className="size-5" aria-hidden="true" />
        <span className="max-sm:hidden">{text.stay.share}</span>
      </button>
    </>
  )
}
