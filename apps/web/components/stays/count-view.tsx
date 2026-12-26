'use client'

import { useEffect } from 'react'

const LOOKING_MS = 3000

/** Tells the API someone looked at this stay, once they have stayed for a moment. */
export function CountView({ slug }: { slug: string }) {
  useEffect(() => {
    const timer = setTimeout(() => {
      fetch(`/api/public/stays/${slug}/views`, { method: 'POST', keepalive: true }).catch(() => {})
    }, LOOKING_MS)
    return () => clearTimeout(timer)
  }, [slug])
  return null
}
