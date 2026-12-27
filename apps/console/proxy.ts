import { type NextRequest, NextResponse } from 'next/server'
import { apiUrl, mediaUrl, webUrl } from './lib/api-url'

/**
 * Sends browser calls for `/api/*` to the API, `/media/*` to where photos are kept, and
 * `/guest/<address of a stay>` to the website. Read at run time, so one build fits every server.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl
  if (pathname.startsWith('/guest/')) {
    return NextResponse.redirect(`${webUrl()}/stays/${pathname.slice('/guest/'.length)}`)
  }
  return NextResponse.rewrite(
    pathname.startsWith('/media/')
      ? mediaUrl() + pathname.slice('/media'.length)
      : new URL(pathname + search, apiUrl()),
  )
}
export const config = { matcher: ['/api/:path*', '/media/:path*', '/guest/:slug'] }
