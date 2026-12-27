import 'server-only'
import { isStaySlug, type StayCard, type StayDetail, type StayResults } from '@easybook/contracts'
import { apiUrl } from './api-url'

/** Reads from the API on the server. Null means the API answered "not found". */
async function read<T>(path: string, patienceMs = 8000): Promise<T | null> {
  const response = await fetch(new URL(path, apiUrl()), {
    cache: 'no-store',
    signal: AbortSignal.timeout(patienceMs),
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`The API answered ${response.status} for ${path}`)
  return (await response.json()) as T
}

export const getStays = async () => (await read<StayCard[]>('/api/public/stays')) ?? []

export const findStays = (query: string) => read<StayResults>(`/api/public/stays/search${query}`)

/** An extra on a stay's page, so a failure or a long wait means none. */
export async function getSimilarStays(slug: string, query: string): Promise<StayCard[]> {
  try {
    return (await read<StayCard[]>(`/api/public/stays/${slug}/similar${query}`, 4000)) ?? []
  } catch (error) {
    console.error('Similar stays could not be loaded:', error)
    return []
  }
}

export const getStay = async (slug: string) =>
  isStaySlug(slug) ? read<StayDetail>(`/api/public/stays/${slug}`) : null
