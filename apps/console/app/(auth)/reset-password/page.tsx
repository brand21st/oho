'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { PasswordField } from '@/components/auth-fields'
import { useSession } from '@/components/session'
import { Button } from '@/components/ui/button'
import { Form, Submit } from '@/components/ui/form'
import { Loading } from '@/components/ui/state'
import { auth } from '@/lib/auth'
import { text } from '@/lib/text'

/** The link in the email signs the person in, so without a session it was used or is too old. */
export default function ResetPasswordPage() {
  const session = useSession()
  const router = useRouter()
  if (session === undefined) return <Loading className="p-0" />
  if (!session) {
    return (
      <>
        <h1 className="text-3xl font-bold">{text.auth.resetExpired}</h1>
        <Button asChild variant="main">
          <Link href="/forgot-password">{text.auth.resetNew}</Link>
        </Button>
      </>
    )
  }
  return (
    <>
      <h1 className="text-3xl font-bold">{text.auth.resetTitle}</h1>
      <Form
        onSave={async (values) => {
          await auth.setPassword(String(values.get('password')))
          router.replace('/')
        }}
      >
        <PasswordField isNew />
        <Submit>{text.auth.resetSave}</Submit>
      </Form>
    </>
  )
}
