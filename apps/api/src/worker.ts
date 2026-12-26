import { readConfig } from './common/config.js'
import { createWorker } from './worker-app.js'

await createWorker(readConfig())
