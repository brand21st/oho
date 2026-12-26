import './globals.css'
import { BRAND } from '@easybook/contracts'
import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import { fontVariables } from '@/lib/fonts'
import { serverText } from '@/lib/server-text'
import { fill } from '@/lib/text'

export const metadata: Metadata = {
  title: fill(serverText.meta.title, { brand: BRAND.name }),
  description: serverText.meta.description,
}
export const viewport: Viewport = { themeColor: '#12372a' }

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" className={fontVariables}>
      <body>{children}</body>
    </html>
  )
}
