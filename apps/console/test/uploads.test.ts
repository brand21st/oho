import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ApiError } from '@/lib/api'
import { Uploads } from '@/lib/uploads'

const TARGET = { propertyId: 'p', businessId: 'b' }
const file = (name: string, type = 'image/jpeg', size = 10) => {
  const made = new File(['x'], name, { type })
  Object.defineProperty(made, 'size', { value: size })
  return made
}
beforeEach(() => {
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:1', revokeObjectURL() {} })
})
afterEach(() => vi.unstubAllGlobals())

function start({ api = vi.fn(async (_path: string, _options?: object) => ({}) as never) } = {}) {
  const sending: { finish: () => void; fail: () => void }[] = []
  const put = vi.fn(
    () =>
      new Promise<void>((finish, reject) => {
        sending.push({ finish, fail: () => reject(new ApiError(0, 'OFFLINE', '')) })
      }),
  )
  const uploads = new Uploads(api, put)
  const states = () => uploads.items().map((item) => item.state)
  return { uploads, api, sending, states }
}
const settle = () => new Promise((resolve) => setTimeout(resolve))

test('three photos are sent at once, and the next starts when one is done', async () => {
  const { uploads, sending, states } = start()
  const arrived = vi.fn(async () => {})
  uploads.onArrived = arrived
  uploads.add(
    TARGET,
    ['1', '2', '3', '4'].map((name) => file(name)),
    's',
  )
  await settle()
  expect(states()).toEqual(['sending', 'sending', 'sending', 'waiting'])
  sending[0]?.finish()
  await settle()
  expect(states()).toEqual(['sending', 'sending', 'sending'])
  expect(arrived).toHaveBeenCalledWith('p')
})

test('trying again uses the same photo, so there is never a copy', async () => {
  const { uploads, api, sending, states } = start()
  uploads.add(TARGET, [file('1')], null)
  await settle()
  sending[0]?.fail()
  await settle()
  expect(states()).toEqual(['failed'])
  uploads.retry(uploads.items()[0]?.id ?? '')
  await settle()
  sending[1]?.finish()
  await settle()
  expect(states()).toEqual([])
  const made = api.mock.calls.filter(([path]) => path === 'properties/p/photos')
  const ids = made.map(([, options]) => (options as { body: { id: string } }).body.id)
  expect(ids).toHaveLength(2)
  expect(ids[0]).toBe(ids[1])
})

test('a photo that arrived although its answer was lost counts as added', async () => {
  const api = vi.fn(async (_path: string, _options?: object) => {
    throw new ApiError(409, 'INVALID_TRANSITION', 'This photo has already been added')
  })
  const { uploads, states } = start({ api })
  uploads.add(TARGET, [file('1')], null)
  await settle()
  expect(states()).toEqual([])
})

test('files that cannot be used are named with the reason', async () => {
  const { uploads } = start()
  const problems = uploads.add(
    TARGET,
    [file('a.heic', 'image/heic'), file('b.jpg', 'image/jpeg', 16_000_000), file('c.jpg')],
    null,
  )
  expect(problems).toEqual([
    'a.heic: Please upload a JPG, PNG or WebP photo.',
    'b.jpg: Photos can be up to 15 MB.',
  ])
  expect(uploads.items()).toHaveLength(1)
})
