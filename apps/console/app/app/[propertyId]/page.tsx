'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { Loading, Message } from '@/components/ui/state'
import { menuFor } from '@/lib/menu'
import { useProperty } from '@/lib/property'
import { text } from '@/lib/text'

/** Opens the first screen this person may use. */
export default function PropertyPage() {
  const { property, business } = useProperty()
  const router = useRouter()
  const first = menuFor(business.role)[0]?.path
  useEffect(() => {
    if (first) router.replace(`/app/${property.id}/${first}`)
  }, [first, property.id, router])
  if (first) return <Loading />
  return <Message title={text.shell.nothingTitle} body={text.shell.nothingBody} />
}
