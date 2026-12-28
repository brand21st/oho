import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'
import { messageOf } from '@/lib/problems'
import { text } from '@/lib/text'

export function Loading({ className }: { className?: string }) {
  return (
    <div role="status" className={cn('grid gap-3 p-5', className)}>
      <span className="sr-only">{text.common.loading}</span>
      {['w-1/3', 'w-full', 'w-2/3'].map((width) => (
        <div key={width} className={cn('h-10 animate-pulse rounded-lg bg-mist', width)} />
      ))}
    </div>
  )
}

export function LoadProblem({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <Message title={text.problem.loadTitle} body={messageOf(error)}>
      <Button variant="main" onClick={retry}>
        {text.common.tryAgain}
      </Button>
    </Message>
  )
}

export function Message({
  title,
  body,
  children,
}: {
  title: string
  body: string
  children?: ReactNode
}) {
  return (
    <section className="mx-auto grid max-w-lg justify-items-start gap-4 px-5 py-16">
      <h1 className="text-3xl font-bold">{title}</h1>
      <p className="text-lg text-leaf">{body}</p>
      {children}
    </section>
  )
}

/** Yellow means that someone has to do something about it. */
export function Notice({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'rounded-lg border border-marigold bg-gold-wash px-4 py-3 font-medium',
        className,
      )}
    >
      {children}
    </div>
  )
}
