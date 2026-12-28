import { join } from 'node:path'
import { LOCAL_DB } from '@easybook/db'

export type PhotoStoreConfig =
  | {
      kind: 'local'
      folder: string
      /** Signs upload links. */
      secret: string
      /** Where a browser on this computer reaches the API. */
      url: string
    }
  | { kind: 'supabase'; url: string; serviceKey: string }

export interface ApiConfig {
  databaseUrl: string
  redisUrl: string
  /** Starts every Redis key, because other apps may share the server. */
  redisPrefix: string
  /** Where Supabase publishes the keys that sign logins, and the name it signs them with. */
  supabaseJwksUrl: string
  supabaseIssuer: string
  /** Makes the private links guests use to open their booking. Changing it breaks no old link. */
  bookingTokenSecret: string
  photoStore: PhotoStoreConfig
  /** Lets anyone sign in with only an email, for local work. */
  devSignIn: boolean
  port: number
  host: string
}

/** Local values apply only outside production, where every address must be given. */
export function readConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const setting = (name: string, local: string) => {
    const value = env[name] || (env.NODE_ENV === 'production' ? undefined : local)
    if (!value) throw new Error(`${name} is not set`)
    return value
  }
  const bookingTokenSecret = setting('BOOKING_TOKEN_SECRET', 'only-for-local-development-links')
  if (bookingTokenSecret.length < 32) {
    throw new Error('BOOKING_TOKEN_SECRET must have at least 32 characters')
  }
  const port = Number(env.PORT || 4000)
  const host = env.HOST || '127.0.0.1'
  const devSignIn = env.DEV_SIGN_IN === '1'
  if (devSignIn && env.NODE_ENV === 'production') {
    throw new Error('DEV_SIGN_IN is not allowed in production')
  }
  if (devSignIn && host !== '127.0.0.1') {
    throw new Error('DEV_SIGN_IN works only when HOST is 127.0.0.1')
  }
  return {
    databaseUrl: setting('DATABASE_URL', LOCAL_DB.appUrl),
    redisUrl: setting('REDIS_URL', 'redis://127.0.0.1:6379/5'),
    redisPrefix: env.REDIS_PREFIX || 'easybook',
    // The addresses of Supabase's local tools.
    supabaseJwksUrl: setting(
      'SUPABASE_JWKS_URL',
      'http://127.0.0.1:54321/auth/v1/.well-known/jwks.json',
    ),
    supabaseIssuer: setting('SUPABASE_ISSUER', 'http://127.0.0.1:54321/auth/v1'),
    bookingTokenSecret,
    photoStore: readPhotoStore(env, port),
    devSignIn,
    port,
    host,
  }
}

function readPhotoStore(env: NodeJS.ProcessEnv, port: number): PhotoStoreConfig {
  const isProduction = env.NODE_ENV === 'production'
  const kind = env.PHOTO_STORE || (isProduction ? 'supabase' : 'local')
  if (kind === 'supabase') {
    const { SUPABASE_URL: url, SUPABASE_SERVICE_KEY: serviceKey } = env
    if (!url) throw new Error('SUPABASE_URL is not set')
    if (!serviceKey) throw new Error('SUPABASE_SERVICE_KEY is not set')
    return { kind, url, serviceKey }
  }
  if (kind !== 'local' || isProduction) {
    throw new Error('PHOTO_STORE must be "supabase", or "local" outside production')
  }
  return {
    kind,
    folder: join(import.meta.dirname, '../../../../.data/photos'),
    secret: 'only-for-local-uploads',
    url: `http://127.0.0.1:${port}`,
  }
}
