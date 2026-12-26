import { randomUUID } from 'node:crypto'
import postgres from 'postgres'
import { createDb, type Db } from '../client.js'
import { APP_TEST_PASSWORD, SERVER_ENV, TEMPLATE_ENV } from './names.js'

export interface TestDb {
  app: Db
  owner: Db
  appUrl: string
  ownerUrl: string
  close(): Promise<void>
}

/** A private copy of the migrated database. `from` reuses another copy with new connections. */
export async function createTestDb(options: { max?: number; from?: TestDb } = {}): Promise<TestDb> {
  const server = process.env[SERVER_ENV]
  const template = process.env[TEMPLATE_ENV]
  if (!server || !template) throw new Error('Add the @easybook/db global setup to vitest.config.ts')

  let ownerUrl = options.from?.ownerUrl
  if (!ownerUrl) {
    const name = `test_${randomUUID().replaceAll('-', '')}`
    const admin = postgres(server, { max: 1, onnotice: () => {} })
    try {
      // The lock stops parallel test files from copying the template at the same moment.
      await admin`select pg_advisory_lock(1)`
      await admin.unsafe(`create database ${name} template ${template}`)
    } finally {
      await admin.end()
    }
    ownerUrl = withDatabase(server, name)
  }
  const appUrl = Object.assign(new URL(ownerUrl), {
    username: 'easybook_app',
    password: APP_TEST_PASSWORD,
  }).toString()

  const app = createDb(appUrl, { max: options.max })
  const owner = createDb(ownerUrl, { max: 3 })
  return {
    app,
    owner,
    appUrl,
    ownerUrl,
    async close() {
      await Promise.all([app.$client.end(), owner.$client.end()])
    },
  }
}

function withDatabase(url: string, name: string): string {
  return Object.assign(new URL(url), { pathname: `/${name}` }).toString()
}
