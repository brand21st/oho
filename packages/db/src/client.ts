import { sql } from 'drizzle-orm'
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema.js'

export type Db = PostgresJsDatabase<typeof schema> & { $client: postgres.Sql }
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

/** `prepare: false` keeps this working behind Supabase's transaction pooler. */
export function createDb(url: string, options: { max?: number } = {}): Db {
  const client = postgres(url, {
    prepare: false,
    max: options.max ?? 10,
    connect_timeout: 10,
    onnotice: () => {},
  })
  return drizzle(client, { schema })
}

/** Runs `work` with row-level security limited to one tenant. */
export function withTenant<T>(db: Db, tenantId: string, work: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id', ${tenantId}, true)`)
    return work(tx)
  })
}

/** Everything that changes `unit_nights` takes this first. Released when the transaction ends. */
export async function lockProperty(tx: Tx, propertyId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${propertyId}, 0))`)
}
