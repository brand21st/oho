// The test API on port 4100, except that similar stays are broken: they never answer for one stay and
// fail for all others.
import { createServer, request } from 'node:http'

createServer((incoming, answer) => {
  const { url = '/', method, headers } = incoming
  if (url.includes('/similar')) {
    if (!url.includes('/two-leaves-homestay/')) answer.writeHead(500).end()
    return
  }
  const passed = request({ port: 4100, host: '127.0.0.1', path: url, method, headers }, (reply) => {
    answer.writeHead(reply.statusCode ?? 502, reply.headers)
    reply.pipe(answer)
  })
  passed.on('error', () => answer.writeHead(502).end())
  incoming.pipe(passed)
}).listen(4198, '127.0.0.1')
