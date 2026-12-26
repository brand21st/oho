import { readdir, readFile } from 'node:fs/promises'
import postgres from 'postgres'

const FOLDER = new URL('../migrations/', import.meta.url)

/** Applies new migration files in name order, all or nothing. Needs the database owner's URL. */
export async function migrate(ownerUrl: string): Promise<void> {
  const files = (await readdir(FOLDER)).filter((name) => name.endsWith('.sql')).sort()
  const client = postgres(ownerUrl, { max: 1, prepare: false, onnotice: () => {} })
  try {
    await client.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtextextended('easybook.migrate', 0))`
      await tx`create schema if not exists migrations`
      await tx`create table if not exists migrations.applied (
        name text primary key, applied_at timestamptz not null default now())`
      const applied = new Set(
        (await tx<{ name: string }[]>`select name from migrations.applied`).map((row) => row.name),
      )
      for (const name of files) {
        if (applied.has(name)) continue
        await tx.unsafe(await readFile(new URL(name, FOLDER), 'utf8'))
        await tx`insert into migrations.applied (name) values (${name})`
      }
    })
  } finally {
    await client.end()
  }
}
