import 'server-only'
import { isStaySlug, type StayCard, type StayDetail, type StayResults } from '@easybook/contracts'
import { apiUrl } from './api-url'

/** Reads from the API on the server. Null means the API answered "not found". */
async function read<T>(path: string): Promise<T | null> {
  const response = await fetch(new URL(path, apiUrl()), {
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`The API answered ${response.status} for ${path}`)
  return (await response.json()) as T
}

export const getStays = async () => (await read<StayCard[]>('/api/public/stays')) ?? []

export const findStays = (query: string) => read<StayResults>(`/api/public/stays/search${query}`)

export const getStay = async (slug: string) =>
  isStaySlug(slug) ? read<StayDetail>(`/api/public/stays/${slug}`) : null
