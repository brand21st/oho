'use client'

import type { PropertyKind } from '@easybook/contracts'
import { createContext, type ReactNode, useContext, useState } from 'react'

type Kind = PropertyKind | null
const KindContext = createContext<{ kind: Kind; setKind(kind: Kind): void }>({
  kind: null,
  setKind() {},
})

/** The type of stay chosen in the header, which filters the rows below it. */
export function HomeKind({ children }: { children: ReactNode }) {
  const [kind, setKind] = useState<Kind>(null)
  return <KindContext value={{ kind, setKind }}>{children}</KindContext>
}
export const useHomeKind = () => useContext(KindContext)
