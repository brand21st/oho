import { createServer } from 'node:http'
import { schema } from '@easybook/db'
import { indiaToday } from '@easybook/domain'
import { eq, sql } from 'drizzle-orm'
import setup from '../../../packages/db/src/testing/global-setup.js'
import { createWorker } from '../src/worker-app.js'
import { startTestApp } from './helpers.js'

/**
 * The API on a throwaway database, for browser tests. Anyone can sign in with an email.
 * E2E_WORKER=1 also starts the worker, which prepares uploaded photos.
 */
const port = Number(process.env.E2E_PORT || 4100)
const stopDatabase = await setup()
const app = await startTestApp({ now: new Date(), port, devSignIn: true }) // the real date, as in the apps
const worker = process.env.E2E_WORKER
  ? await createWorker(app.config, { ...app.options, photoRetryMs: 200 })
  : undefined

// Does the work of EasyBook's team, which has no screens yet: POST /publish/<property id>.
const team = createServer(async (request, response) => {
  const id = request.url?.split('/')[2] ?? ''
  const { properties } = schema
  await app.db.owner.update(properties).set({ status: 'published' }).where(eq(properties.id, id))
  await app.db.app.execute(sql`select refresh_stay_index(${indiaToday(new Date())})`)
  response.end()
})
team.listen(port + 1, '127.0.0.1')
await app.api.listen(port, '127.0.0.1')

const stop = async () => {
  team.close()
  await worker?.close()
  await app.close()
  await stopDatabase()
  process.exit(0)
}
process.once('SIGINT', stop).once('SIGTERM', stop)
