'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'

/** Panels live in the address, so Back closes them and a link opens them. */
export function usePanel() {
  const params = useSearchParams()
  const path = usePathname()
  const router = useRouter()
  return {
    open: (name: string) => params.get(name),
    link: (name: string, value: string) => `${path}?${new URLSearchParams({ [name]: value })}`,
    close: () => router.replace(path, { scroll: false }),
    /** Goes on to another panel. */
    move: (name: string, value: string) =>
      router.replace(`${path}?${new URLSearchParams({ [name]: value })}`, { scroll: false }),
  }
}
