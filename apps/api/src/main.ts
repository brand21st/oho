import { join } from 'node:path'
import { createApi } from './app.js'
import { readConfig } from './common/config.js'

const config = readConfig()
const devKeyFile = join(import.meta.dirname, '../../../.data/dev-sign-in-key.json')
const api = await createApi(config, { devKeyFile })
await api.listen(config.port, config.host)
