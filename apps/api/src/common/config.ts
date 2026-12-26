import { LOCAL_DB } from '@easybook/db'

export interface ApiConfig {
  databaseUrl: string
  redisUrl: string
  /** Starts every Redis key, because other apps may share the server. */
  redisPrefix: string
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
  return {
    databaseUrl: setting('DATABASE_URL', LOCAL_DB.appUrl),
    redisUrl: setting('REDIS_URL', 'redis://127.0.0.1:6379/5'),
    redisPrefix: env.REDIS_PREFIX || 'easybook',
    port: Number(env.PORT || 4000),
    host: env.HOST || '127.0.0.1',
  }
}
