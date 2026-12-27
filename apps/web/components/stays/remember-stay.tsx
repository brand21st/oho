'use client'

import { useEffect } from 'react'
import { keepStay, type TileStay } from '@/lib/kept-stays'

/** Lets the home page offer the way back to this stay. Kept in this browser only. */
export function RememberStay({ stay }: { stay: TileStay }) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: once for each stay, not each render
  useEffect(() => keepStay('recent', stay), [stay.slug])
  return null
}
