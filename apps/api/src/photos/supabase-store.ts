import type { PhotoStoreConfig } from '../common/config.js'
import type { ObjectStore } from './object-store.js'
import { PhotoProblem } from './photo-image.js'

const TIMEOUT_MS = 30_000
const REMOVE_AT_ONCE = 100

/**
 * Supabase Storage. The first part of a key is its bucket: `uploads` is private, `photos` public.
 * Its upload links last two hours, which cannot be changed from here.
 */
export class SupabaseStore implements ObjectStore {
  private readonly root: string
  private readonly keyHeaders: Record<string, string>

  constructor({ url, serviceKey }: Extract<PhotoStoreConfig, { kind: 'supabase' }>) {
    this.root = `${url.replace(/\/+$/, '')}/storage/v1`
    // New secret keys are not tokens, so Supabase takes them only as `apikey`. Old ones are both.
    this.keyHeaders = {
      apikey: serviceKey,
      ...(serviceKey.startsWith('eyJ') && { authorization: `Bearer ${serviceKey}` }),
    }
  }

  async signUpload(key: string, contentType: string) {
    const response = await this.call('POST', `upload/sign/${key}`, {
      headers: { 'content-type': 'application/json', 'x-upsert': 'true' },
      body: '{}',
    })
    const { url } = (await response.json()) as { url: string }
    return { url: this.root + url, headers: { 'content-type': contentType } }
  }

  async exists(key: string): Promise<boolean> {
    const response = await this.find(`info/${key}`)
    await response?.body?.cancel()
    return response !== null
  }

  async read(key: string, maxBytes: number): Promise<Buffer | null> {
    const response = await this.find(key)
    if (!response) return null
    if (Number(response.headers.get('content-length')) > maxBytes) {
      await response.body?.cancel()
      throw new PhotoProblem('too_large')
    }
    const body = Buffer.from(await response.arrayBuffer())
    if (body.length > maxBytes) throw new PhotoProblem('too_large')
    return body
  }

  async publish(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.call('POST', key, {
      headers: {
        'content-type': contentType,
        'cache-control': 'max-age=31536000',
        'x-upsert': 'true',
      },
      body: new Uint8Array(body),
    })
  }

  async remove(keys: string[]): Promise<void> {
    const buckets = Map.groupBy(keys, (key) => key.slice(0, key.indexOf('/')))
    for (const [bucket, own] of buckets) {
      const names = own.map((key) => key.slice(bucket.length + 1))
      for (let start = 0; start < names.length; start += REMOVE_AT_ONCE) {
        await this.call('DELETE', bucket, {
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ prefixes: names.slice(start, start + REMOVE_AT_ONCE) }),
        })
      }
    }
  }

  /** Null when there is no such file. */
  private async find(path: string): Promise<Response | null> {
    const response = await this.request('GET', path)
    if (response.ok) return response
    // Supabase answers 400 for a missing file and gives the real reason in the body.
    const reason = (await response.json().catch(() => ({}))) as Record<string, unknown>
    if (reason.code === 'NoSuchKey' || (!reason.code && reason.statusCode === '404')) return null
    throw failure('GET', response.status)
  }

  private async call(method: string, path: string, init: RequestInit): Promise<Response> {
    const response = await this.request(method, path, init)
    if (response.ok) return response
    await response.body?.cancel()
    throw failure(method, response.status)
  }

  private request(method: string, path: string, init: RequestInit = {}): Promise<Response> {
    return fetch(`${this.root}/object/${path}`, {
      ...init,
      method,
      headers: { ...init.headers, ...this.keyHeaders },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  }
}

const failure = (method: string, status: number) =>
  new Error(`Supabase Storage answered ${status} to ${method}`)
