import setup from '../../../packages/db/src/testing/global-setup.js'
import { startTestApp } from './helpers.js'

/** The API on a throwaway database, for the website's browser tests. */
const stopDatabase = await setup()
const app = await startTestApp({ now: new Date() }) // the website uses the real date too
await app.api.listen(4100, '127.0.0.1')

const stop = async () => {
  await app.close()
  await stopDatabase()
  process.exit(0)
}
process.once('SIGINT', stop).once('SIGTERM', stop)
