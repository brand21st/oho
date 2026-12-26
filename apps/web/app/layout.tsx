import './globals.css'
import { BRAND } from '@easybook/contracts'
import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import { fontVariables } from '@/lib/fonts'
import { fill, text } from '@/lib/text'

export const metadata: Metadata = {
  title: fill(text.meta.title, { brand: BRAND.name }),
  description: text.meta.description,
}
export const viewport: Viewport = { themeColor: '#12372a' }

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" className={fontVariables}>
      <body>{children}</body>
    </html>
  )
}
