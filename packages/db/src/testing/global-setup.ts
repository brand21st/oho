import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import EmbeddedPostgres from 'embedded-postgres'
import postgres from 'postgres'
import { migrate } from '../migrate.js'
import { APP_TEST_PASSWORD, SERVER_ENV, TEMPLATE_ENV } from './names.js'

/** Starts one throwaway Postgres for the test run, or uses TEST_DATABASE_URL. */
export default async function setup(): Promise<() => Promise<void>> {
  let stop = async () => {}
  let server = process.env.TEST_DATABASE_URL
  if (!server) {
    const port = await freePort()
    const folder = await mkdtemp(join(tmpdir(), 'easybook-pg-'))
    const pg = new EmbeddedPostgres({
      databaseDir: folder,
      port,
      user: 'postgres',
      password: 'test-only',
      persistent: false,
      // On Linux and Mac its install script makes these links, but pnpm skips such scripts.
      autoRehydrateSymlinks: true,
      initdbFlags: ['--encoding=UTF8', '--locale=C'],
      // The data is thrown away, so skip waiting for the disk.
      postgresFlags: [
        '-c',
        'fsync=off',
        '-c',
        'synchronous_commit=off',
        '-c',
        'max_connections=200',
      ],
      onLog: () => {},
    })
    await pg.initialise()
    await pg.start()
    server = `postgres://postgres:test-only@127.0.0.1:${port}/postgres`
    stop = async () => {
      await pg.stop()
      await rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
    }
  }

  const template = `easybook_template_${process.pid}`
  const templateUrl = Object.assign(new URL(server), { pathname: `/${template}` }).toString()
  const admin = postgres(server, { max: 1, onnotice: () => {} })
  try {
    await admin.unsafe(`create database ${template}`)
    await addSupabaseDefaults(templateUrl)
    await migrate(templateUrl)
    await admin.unsafe(`alter role easybook_app password '${APP_TEST_PASSWORD}'`)
  } catch (error) {
    await stop()
    throw error
  } finally {
    await admin.end()
  }
  process.env[SERVER_ENV] = server
  process.env[TEMPLATE_ENV] = template
  return stop
}

/** Supabase gives its public API roles rights on everything new, so tests start the same way. */
async function addSupabaseDefaults(url: string) {
  const client = postgres(url, { max: 1, onnotice: () => {} })
  try {
    for (const role of ['anon', 'authenticated']) {
      const found = await client`select from pg_roles where rolname = ${role}`
      if (found.length === 0) await client.unsafe(`create role ${role} nologin`)
      for (const kind of ['tables', 'functions', 'sequences']) {
        await client.unsafe(
          `alter default privileges in schema public grant all on ${kind} to ${role}`,
        )
      }
    }
  } finally {
    await client.end()
  }
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address()
      probe.close(() =>
        typeof address === 'object' && address
          ? resolve(address.port)
          : reject(new Error('No port')),
      )
    })
  })
}
