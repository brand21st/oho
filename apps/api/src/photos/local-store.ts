import { createHmac, timingSafeEqual } from 'node:crypto'
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { Clock } from '../common/clock.js'
import type { PhotoStoreConfig } from '../common/config.js'
import type { ObjectStore } from './object-store.js'
import { PhotoProblem } from './photo-image.js'

const LINK_MS = 10 * 60_000
// Exactly three plain parts, so a key can never point outside the folder.
const KEY = /^(photos|uploads)\/[\w-]+\/[\w-]+(\.webp)?$/

export const isKey = (key: string) => KEY.test(key)

/** Photo files in a folder on this computer, for local work and tests. */
export class LocalStore implements ObjectStore {
  constructor(
    private readonly config: Extract<PhotoStoreConfig, { kind: 'local' }>,
    private readonly clock: Clock,
  ) {}

  async signUpload(key: string, contentType: string) {
    const expires = String(this.clock.now().getTime() + LINK_MS)
    const query = new URLSearchParams({ expires, signature: this.sign(key, contentType, expires) })
    return {
      url: `${this.config.url}/media/${key}?${query}`,
      headers: { 'content-type': contentType },
    }
  }

  isSigned(key: string, contentType: string, expires: string, signature: string): boolean {
    const expected = Buffer.from(this.sign(key, contentType, expires))
    const given = Buffer.from(signature)
    return (
      given.length === expected.length &&
      timingSafeEqual(given, expected) &&
      Number(expires) > this.clock.now().getTime()
    )
  }

  async exists(key: string): Promise<boolean> {
    return stat(this.file(key)).then(
      () => true,
      () => false,
    )
  }

  async read(key: string, maxBytes: number): Promise<Buffer | null> {
    try {
      const file = this.file(key)
      if ((await stat(file)).size > maxBytes) throw new PhotoProblem('too_large')
      return await readFile(file)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw error
    }
  }

  async publish(key: string, body: Buffer): Promise<void> {
    const file = this.file(key)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, body)
  }

  async remove(keys: string[]): Promise<void> {
    await Promise.all(keys.map((key) => rm(this.file(key), { force: true })))
  }

  private file(key: string) {
    if (!isKey(key)) throw new Error('This is not the key of a photo')
    return join(this.config.folder, key)
  }

  private sign(key: string, contentType: string, expires: string) {
    return createHmac('sha256', this.config.secret)
      .update([key, contentType, expires].join('\n'))
      .digest('hex')
  }
}
