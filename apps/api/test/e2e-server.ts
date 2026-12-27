import setup from '../../../packages/db/src/testing/global-setup.js'
import { startTestApp } from './helpers.js'

/** The API on a throwaway database, for browser tests. Anyone can sign in with an email. */
const port = Number(process.env.E2E_PORT || 4100)
const stopDatabase = await setup()
const app = await startTestApp({ now: new Date(), port, devSignIn: true }) // the real date, as in the apps
await app.api.listen(port, '127.0.0.1')

const stop = async () => {
  await app.close()
  await stopDatabase()
  process.exit(0)
}
process.once('SIGINT', stop).once('SIGTERM', stop)
