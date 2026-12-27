import { LOCAL_DB } from '@easybook/db'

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
    port: Number(env.PORT || 4000),
    host: env.HOST || '127.0.0.1',
  }
}
