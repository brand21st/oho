'use client'

import Link from 'next/link'
import { useState } from 'react'
import { EmailField, linkClass } from '@/components/auth-fields'
import { Form, Submit } from '@/components/ui/form'
import { auth } from '@/lib/auth'
import { text } from '@/lib/text'
import { typed } from '@/lib/values'

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false)
  return (
    <>
      <div className="grid gap-2">
        <h1 className="text-3xl font-bold">{text.auth.forgotTitle}</h1>
        <p role="status" className="text-lg">
          {sent ? text.auth.forgotSent : text.auth.forgotBody}
        </p>
      </div>
      {!sent && (
        <Form
          onSave={async (values) => {
            await auth.sendReset(typed(values, 'email'))
            setSent(true)
          }}
        >
          <EmailField />
          <Submit>{text.auth.forgotSend}</Submit>
        </Form>
      )}
      <Link href="/sign-in" className={linkClass}>
        {text.auth.toSignIn}
      </Link>
    </>
  )
}
