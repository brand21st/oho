'use client'

import { LoadProblem } from '@/components/ui/state'

export default function ErrorPage({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <main>
      <LoadProblem error={error} retry={retry} />
    </main>
  )
}
