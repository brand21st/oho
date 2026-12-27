import type { ErrorCode } from '@easybook/contracts'
import { type AuthClient, auth } from './auth'

export class ApiError extends Error {
  override readonly name = 'ApiError'
  constructor(
    readonly status: number,
    readonly code: ErrorCode | 'OFFLINE',
    message: string,
    readonly details?: unknown,
  ) {
    super(message)
  }
}
export interface ApiOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  businessId?: string
}

export function createApi(login: Pick<AuthClient, 'session'>) {
  return async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
    const { method = 'GET', body, businessId } = options
    const send = async (fresh: boolean) => {
      const session = await login.session(fresh)
      try {
        return await fetch(`/api/${path}`, {
          method,
          headers: {
            ...(session && { authorization: `Bearer ${session.accessToken}` }),
            ...(businessId && { 'x-tenant-id': businessId }),
            ...(body !== undefined && { 'content-type': 'application/json' }),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        })
      } catch {
        throw new ApiError(0, 'OFFLINE', 'No connection')
      }
    }
    let response = await send(false)
    if (response.status === 401) response = await send(true)
    const text = await response.text().catch(() => '')
    const answer = parse(text)
    if (response.ok) return answer as T
    const error = (answer as { error?: { code: ErrorCode; message: string; details?: unknown } })
      ?.error
    // The website server answers in its own words when the API is down.
    if (!error) throw new ApiError(response.status, 'OFFLINE', 'The API did not answer')
    throw new ApiError(response.status, error.code, error.message, error.details)
  }
}
export const api = createApi(auth)

function parse(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}
