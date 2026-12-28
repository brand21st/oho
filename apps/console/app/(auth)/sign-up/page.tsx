'use client'

import Link from 'next/link'
import { useState } from 'react'
import { EmailField, linkClass, PasswordField, useReturn } from '@/components/auth-fields'
import { Form, Submit } from '@/components/ui/form'
import { auth } from '@/lib/auth'
import { fill, text } from '@/lib/text'
import { typed } from '@/lib/values'

export default function SignUpPage() {
  const { next, query } = useReturn()
  const [sentTo, setSentTo] = useState('')
  if (sentTo) {
    return (
      <div role="status" className="grid gap-3">
        <h1 className="text-3xl font-bold">{text.auth.confirmTitle}</h1>
        <p className="text-lg break-words">{fill(text.auth.confirmBody, { email: sentTo })}</p>
      </div>
    )
  }
  return (
    <>
      <div className="grid gap-2">
        <h1 className="text-3xl font-bold">{text.auth.signUpTitle}</h1>
        <p className="text-leaf">{text.auth.signUpBody}</p>
      </div>
      <Form
        onSave={async (values) => {
          const email = typed(values, 'email')
          const result = await auth.signUp(email, String(values.get('password')), next)
          if (result === 'confirm_email') setSentTo(email)
        }}
      >
        <EmailField />
        <PasswordField isNew />
        <Submit>{text.auth.signUp}</Submit>
      </Form>
      <Link href={`/sign-in${query}`} className={linkClass}>
        {text.auth.toSignIn}
      </Link>
    </>
  )
}
