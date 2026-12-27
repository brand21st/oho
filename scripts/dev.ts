import { type ChildProcess, execFileSync, spawn } from 'node:child_process'
import { connect } from 'node:net'
import { join } from 'node:path'
import { startLocalDatabase } from '../packages/db/src/dev-server.js'
import { LOCAL_DB } from '../packages/db/src/local.js'

// Starts everything for local work: Postgres, API, worker, website and the hotels' console. Ctrl+C stops it all.

const root = join(import.meta.dirname, '..')
const webPort = Number(process.env.WEB_PORT || 3000)
const consolePort = Number(process.env.CONSOLE_PORT || 3001)
const apiPort = Number(process.env.PORT || 4000)

const isOpen = (port: number) =>
  new Promise<boolean>((resolve) => {
    const socket = connect(port, '127.0.0.1')
    socket.once('connect', () => resolve(true)).once('error', () => resolve(false))
    socket.once('connect', () => socket.destroy())
  })

for (const [name, port] of [
  ['The database', LOCAL_DB.port],
  ['The API', apiPort],
  ['The website', webPort],
  ['The console', consolePort],
] as const) {
  if (await isOpen(port)) {
    console.error(`${name} needs port ${port}, but another program is using it.`)
    process.exit(1)
  }
}
if (!process.env.REDIS_URL && !(await isOpen(6379))) {
  console.error('Redis is not running on port 6379. Start Memurai or Redis, then try again.')
  process.exit(1)
}

// The website and the console read the compiled output of these packages.
for (const name of ['contracts', 'domain']) {
  execFileSync(
    process.execPath,
    ['node_modules/typescript/bin/tsc', '-p', `packages/${name}/tsconfig.build.json`],
    { cwd: root, stdio: 'inherit' },
  )
}

console.log('Starting the database. The first start takes a little longer.')
const stopDatabase = await startLocalDatabase(join(root, '.data/pg'))

const children: ChildProcess[] = []
let stopping = false

function start(folder: string, args: string[], env: Record<string, string> = {}) {
  const child = spawn(process.execPath, args, {
    cwd: join(root, folder),
    stdio: 'inherit',
    env: { ...process.env, ...env },
  })
  child.once('exit', () => stop(1))
  children.push(child)
}

async function stop(code: number) {
  if (stopping) return
  stopping = true
  for (const { pid, exitCode } of children) {
    if (!pid || exitCode !== null) continue
    try {
      // On Windows, ending a process leaves the ones it started running, so end the whole tree.
      if (process.platform === 'win32') {
        execFileSync('taskkill', ['/T', '/F', '/PID', String(pid)], { stdio: 'ignore' })
      } else process.kill(pid)
    } catch {
      // It had already stopped.
    }
  }
  await stopDatabase()
  process.exit(code)
}
process.once('SIGINT', () => stop(0)).once('SIGTERM', () => stop(0))

const typescript = ['--watch', '--import', 'tsx', '--conditions=@easybook/source']
start('apps/api', [...typescript, 'src/main.ts'], {
  PORT: String(apiPort),
  DEV_SIGN_IN: '1',
})
start('apps/api', [...typescript, 'src/worker.ts'])
start('apps/web', ['node_modules/next/dist/bin/next', 'dev', '--port', String(webPort)], {
  API_URL: `http://127.0.0.1:${apiPort}`,
})
start('apps/console', ['node_modules/next/dist/bin/next', 'dev', '--port', String(consolePort)], {
  API_URL: `http://127.0.0.1:${apiPort}`,
  NEXT_PUBLIC_DEV_SIGN_IN: '1',
  NEXT_PUBLIC_WEB_URL: `http://localhost:${webPort}`,
})
console.log(`For hotels: http://localhost:${consolePort}`)
console.log(
  `Website: http://localhost:${webPort}   First time? Run "pnpm seed" in another terminal.`,
)
