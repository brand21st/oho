import { existsSync } from 'node:fs'
import { join } from 'node:path'
import EmbeddedPostgres from 'embedded-postgres'
import postgres from 'postgres'
import { LOCAL_DB } from './local.js'
import { migrate } from './migrate.js'

/** Starts this project's own Postgres, keeps its data in `folder` and applies new migrations. */
export async function startLocalDatabase(folder: string): Promise<() => Promise<void>> {
  const pg = new EmbeddedPostgres({
    databaseDir: folder,
    port: LOCAL_DB.port,
    user: 'postgres',
    password: LOCAL_DB.password,
    persistent: true,
    // On Linux and Mac its install script makes these links, but pnpm skips such scripts.
    autoRehydrateSymlinks: true,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    postgresFlags: ['-c', 'listen_addresses=127.0.0.1'],
    onLog: () => {},
  })
  if (!existsSync(join(folder, 'PG_VERSION'))) await pg.initialise()
  await pg.start()

  try {
    await prepareDatabase()
  } catch (error) {
    await pg.stop() // otherwise it keeps running and blocks the next start
    throw error
  }
  return () => pg.stop()
}

async function prepareDatabase() {
  const admin = postgres(
    Object.assign(new URL(LOCAL_DB.ownerUrl), { pathname: '/postgres' }).href,
    {
      max: 1,
      onnotice: () => {},
    },
  )
  try {
    const found = await admin`select from pg_database where datname = 'easybook'`
    if (found.length === 0) await admin`create database easybook`
    await migrate(LOCAL_DB.ownerUrl)
    await admin.unsafe(`alter role easybook_app password '${LOCAL_DB.password}'`)
  } finally {
    await admin.end()
  }
}
