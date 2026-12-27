import { MAX_PHOTO_BYTES, PHOTO_TYPES, type UploadTicket } from '@easybook/contracts/photos'
import { ApiError, type ApiOptions } from './api'
import { messageOf } from './problems'
import { fill, text } from './text'

export interface UploadItem {
  id: string
  propertyId: string
  spaceId: string | null
  preview: string
  progress: number
  state: 'waiting' | 'sending' | 'preparing' | 'failed'
  problem?: string
}
type Place = Pick<UploadItem, 'id' | 'propertyId' | 'spaceId'>
interface Target {
  propertyId: string
  businessId: string
}
type Api = <T>(path: string, options?: ApiOptions) => Promise<T>
type Put = (ticket: UploadTicket, file: File, onProgress: (part: number) => void) => Promise<void>

const AT_ONCE = 3
/** A photo that has not moved for this long is stuck, and would keep the others waiting. */
const STALLED_MS = 60_000
const TYPES: readonly string[] = PHOTO_TYPES

/** Sends photos while the person goes on working, also on other screens. */
export class Uploads {
  /** Loads the photos again, so the new one is there before its upload disappears. */
  onArrived: (propertyId: string) => Promise<unknown> = async () => {}
  private list: UploadItem[] = []
  private readonly files = new Map<string, { file: File; businessId: string }>()
  private readonly listeners = new Set<() => void>()
  private active = 0

  constructor(
    private readonly api: Api,
    private readonly put: Put,
  ) {}

  items = () => this.list
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
  isBusy = () => this.list.some((item) => item.state !== 'failed')

  /** Answers with a sentence for each file that cannot be used. */
  add({ propertyId, businessId }: Target, files: File[], spaceId: string | null): string[] {
    const problems: string[] = []
    const added: UploadItem[] = []
    for (const file of files) {
      const problem = problemWith(file)
      if (problem) {
        problems.push(fill(problem, { name: file.name }))
        continue
      }
      const id = crypto.randomUUID()
      this.files.set(id, { file, businessId })
      const preview = URL.createObjectURL(file)
      added.push({ id, propertyId, spaceId, preview, progress: 0, state: 'waiting' })
    }
    this.show([...this.list, ...added])
    this.startNext()
    return problems
  }

  retry(id: string) {
    this.change(id, { state: 'waiting', progress: 0, problem: undefined })
    this.startNext()
  }

  /** Also takes away the place that was made for the photo. */
  dismiss(id: string) {
    const item = this.list.find((entry) => entry.id === id)
    const businessId = this.files.get(id)?.businessId
    this.drop(id)
    if (!item) return
    // Without an answer, the place is cleared within a day.
    this.api(`photos/${id}`, { method: 'DELETE', businessId })
      .catch(() => {})
      .then(() => this.onArrived(item.propertyId))
      .catch(() => {})
  }

  /** For when someone signs out. */
  clear() {
    for (const { id } of this.list) this.drop(id)
  }

  private startNext() {
    while (this.active < AT_ONCE) {
      const next = this.list.find((item) => item.state === 'waiting')
      if (!next) return
      this.active++
      this.change(next.id, { state: 'sending' })
      this.send(next).finally(() => {
        this.active--
        this.startNext()
      })
    }
  }

  private async send({ id, propertyId, spaceId }: Place): Promise<void> {
    const entry = this.files.get(id)
    if (!entry) return
    const { file, businessId } = entry
    try {
      const body = { id, spaceId, contentType: file.type, bytes: file.size }
      const path = `properties/${propertyId}/photos`
      const ticket = await this.api<UploadTicket>(path, { method: 'POST', body, businessId }).catch(
        (error) => {
          // An earlier try worked although its answer was lost. Only the last step is repeated.
          if (error instanceof ApiError && error.code === 'INVALID_TRANSITION') return null
          throw error
        },
      )
      if (ticket) await this.put(ticket, file, (progress) => this.change(id, { progress }))
      if (!this.files.has(id)) return
      this.change(id, { state: 'preparing', progress: 1 })
      await this.api(`photos/${id}/finish`, { method: 'POST', businessId })
    } catch (error) {
      if (spaceId && isSpaceGone(error)) {
        this.change(id, { spaceId: null })
        return this.send({ id, propertyId, spaceId: null })
      }
      const isLost = error instanceof ApiError && error.code === 'OFFLINE'
      const problem = isLost ? text.photos.notAdded : messageOf(error)
      this.change(id, { state: 'failed', problem })
      // Its place in the list was made, so the order on this screen is an old one now.
      return void this.onArrived(propertyId).catch(() => {})
    }
    await this.onArrived(propertyId).catch(() => {})
    this.drop(id)
  }

  private change(id: string, values: Partial<UploadItem>) {
    this.show(this.list.map((item) => (item.id === id ? { ...item, ...values } : item)))
  }
  private drop(id: string) {
    const item = this.list.find((entry) => entry.id === id)
    if (item) URL.revokeObjectURL(item.preview)
    this.files.delete(id)
    this.show(this.list.filter((entry) => entry.id !== id))
  }
  private show(list: UploadItem[]) {
    this.list = list
    for (const listener of this.listeners) listener()
  }
}

function isSpaceGone(error: unknown): boolean {
  if (!(error instanceof ApiError) || error.code !== 'VALIDATION_FAILED') return false
  return ((error.details ?? []) as { field: string }[]).some(({ field }) => field === 'spaceId')
}

function problemWith({ type, size }: File): string | null {
  if (!TYPES.includes(type)) return text.photos.wrongType
  if (size > MAX_PHOTO_BYTES) return text.photos.tooBig
  return size === 0 ? text.photos.empty : null
}

/** `fetch` cannot tell how much has been sent. */
export const putFile: Put = (ticket, file, onProgress) =>
  new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    let timer: ReturnType<typeof setTimeout>
    const fail = () => {
      clearTimeout(timer)
      reject(new ApiError(request.status, 'OFFLINE', 'The photo was not sent'))
    }
    const moved = () => {
      clearTimeout(timer)
      timer = setTimeout(() => request.abort(), STALLED_MS)
    }
    request.open('PUT', ticket.url)
    for (const [name, value] of Object.entries(ticket.headers)) {
      request.setRequestHeader(name, value)
    }
    request.upload.onprogress = ({ loaded, total }) => {
      moved()
      onProgress(total ? loaded / total : 0)
    }
    request.onload = () => {
      if (request.status < 200 || request.status >= 300) return fail()
      clearTimeout(timer)
      resolve()
    }
    request.onerror = fail
    request.onabort = fail
    moved()
    request.send(file)
  })
