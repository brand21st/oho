'use client'

import { useLayoutEffect, useRef } from 'react'

/**
 * A search hides the sections above the results, which would leave someone who filtered from far
 * down the page past the first results. This brings the start of the list back.
 */
export function ResultsInView({ query, target }: { query: string; target: string }) {
  const last = useRef(query)
  useLayoutEffect(() => {
    if (last.current === query) return
    last.current = query
    const results = document.getElementById(target)
    if (results && results.getBoundingClientRect().top < 0) {
      results.scrollIntoView({ behavior: 'instant' })
    }
  }, [query, target])
  return null
}
