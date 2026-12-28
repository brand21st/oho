import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Message } from '@/components/ui/state'
import { text } from '@/lib/text'

export function NotAvailable() {
  return (
    <main>
      <Message title={text.missing.title} body={text.missing.body}>
        <Button asChild variant="main">
          <Link href="/">{text.common.home}</Link>
        </Button>
      </Message>
    </main>
  )
}
