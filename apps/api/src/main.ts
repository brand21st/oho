import { createApi } from './app.js'
import { readConfig } from './common/config.js'

const config = readConfig()
const api = await createApi(config)
await api.listen(config.port, config.host)
