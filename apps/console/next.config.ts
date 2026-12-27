import { join } from 'node:path'
import type { NextConfig } from 'next'
import { PHASE_PRODUCTION_BUILD } from 'next/constants'
import { missingSignIn } from './lib/auth/settings'

const headers = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'no-referrer' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Robots-Tag', value: 'noindex' },
]
const config: NextConfig = {
  // The repository root, so Next does not pick another lockfile further up the disk.
  turbopack: { root: join(import.meta.dirname, '../..') },
  images: { formats: ['image/avif', 'image/webp'] },
  poweredByHeader: false,
  headers: async () => [{ source: '/:path*', headers }],
}
export default function configure(phase: string): NextConfig {
  const problem = missingSignIn(process.env)
  if (phase === PHASE_PRODUCTION_BUILD && problem) throw new Error(problem)
  return config
}
