import { type NextRequest, NextResponse } from 'next/server'
import { apiUrl, mediaUrl } from './lib/api-url'

/**
 * Sends browser calls for `/api/*` to the API, and `/media/*` to where photos are kept.
 * Read at run time, so one build fits every server.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  return NextResponse.rewrite(
    pathname.startsWith('/media/')
      ? mediaUrl() + pathname.slice('/media'.length)
      : new URL(pathname + search, apiUrl()),
  )
}
export const config = { matcher: ['/api/:path*', '/media/:path*'] }
