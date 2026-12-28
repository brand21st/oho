import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import {
  calculateJwkThumbprint,
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  importJWK,
  type JWK,
  type JWTVerifyGetKey,
  SignJWT,
} from 'jose'

export const DEV_ISSUER = 'http://development.easybook.invalid'
const HOURS = 12

/** Signs people in by email alone, for work on this computer. Never part of a deployed API. */
export class DevSignIn {
  private constructor(
    private readonly key: Parameters<SignJWT['sign']>[0],
    private readonly kid: string,
    readonly keySet: JWTVerifyGetKey,
  ) {}

  /** Without a file the key lasts as long as the program, so nobody stays signed in after it. */
  static async create(keyFile?: string): Promise<DevSignIn> {
    const saved = keyFile && (await readFile(keyFile, 'utf8').catch(() => undefined))
    const jwk = saved ? (JSON.parse(saved) as JWK) : await makeKey()
    if (keyFile && !saved) {
      await mkdir(dirname(keyFile), { recursive: true })
      await writeFile(keyFile, JSON.stringify(jwk), { mode: 0o600 })
    }
    const { d: _, ...publicKey } = jwk
    return new DevSignIn(
      await importJWK(jwk, 'ES256'),
      jwk.kid as string,
      createLocalJWKSet({ keys: [publicKey] }),
    )
  }

  async sign(email: string, now: Date): Promise<{ accessToken: string; expiresAt: string }> {
    const known = email.trim().toLowerCase()
    const expiresAt = new Date(now.getTime() + HOURS * 3_600_000)
    const accessToken = await new SignJWT({ role: 'authenticated', email: known })
      .setProtectedHeader({ alg: 'ES256', kid: this.kid })
      .setSubject(userIdOf(known))
      .setIssuer(DEV_ISSUER)
      .setAudience('authenticated')
      .setExpirationTime(expiresAt)
      .sign(this.key)
    return { accessToken, expiresAt: expiresAt.toISOString() }
  }
}

async function makeKey(): Promise<JWK> {
  const { privateKey } = await generateKeyPair('ES256', { extractable: true })
  const jwk = await exportJWK(privateKey)
  return { ...jwk, alg: 'ES256', kid: await calculateJwkThumbprint(jwk) }
}

/** The same person for the same email, without keeping a list. */
function userIdOf(email: string): string {
  const hex = createHash('sha256').update(email).digest('hex')
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `8${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-')
}
