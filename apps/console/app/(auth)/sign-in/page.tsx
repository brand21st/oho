'use client'

import Link from 'next/link'
import { EmailField, linkClass, PasswordField, useReturn } from '@/components/auth-fields'
import { Form, Submit } from '@/components/ui/form'
import { auth } from '@/lib/auth'
import { text } from '@/lib/text'
import { typed } from '@/lib/values'

export default function SignInPage() {
  const { query } = useReturn()
  return (
    <>
      <h1 className="text-3xl font-bold">{text.auth.signInTitle}</h1>
      <Form
        onSave={(values) => auth.signIn(typed(values, 'email'), String(values.get('password')))}
      >
        <EmailField />
        <PasswordField />
        <Submit>{text.auth.signIn}</Submit>
      </Form>
      <div className="grid justify-items-start">
        <Link href="/forgot-password" className={linkClass}>
          {text.auth.forgot}
        </Link>
        <Link href={`/sign-up${query}`} className={linkClass}>
          {text.auth.toSignUp}
        </Link>
      </div>
    </>
  )
}
