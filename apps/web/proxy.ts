import { type NextRequest, NextResponse } from 'next/server'
import { apiUrl } from './lib/api-url'

/** Sends browser calls for `/api/*` to the API. Read at run time, so one build fits every server. */
export function proxy(request: NextRequest) {
  return NextResponse.rewrite(new URL(request.nextUrl.pathname + request.nextUrl.search, apiUrl()))
}
export const config = { matcher: '/api/:path*' }
