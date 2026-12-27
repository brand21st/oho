import { AppError } from '@easybook/contracts'
import { MAX_PHOTO_BYTES } from '@easybook/contracts/photos'
import { Controller, Get, HttpCode, Inject, Options, Put, Req, Res } from '@nestjs/common'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { notFound } from '../identity/actor.js'
import { isKey, type LocalStore } from './local-store.js'
import { OBJECT_STORE } from './object-store.js'

const KEY_PATH = ':area/:owner/:file'
const keyOf = (request: FastifyRequest) => {
  const { area, owner, file } = request.params as Record<string, string>
  return `${area}/${owner}/${file}`
}

/** Does the work of Supabase Storage on this computer. Never part of a deployed API. */
@Controller('media')
export class LocalStoreController {
  constructor(@Inject(OBJECT_STORE) private readonly store: LocalStore) {}

  @Get(KEY_PATH)
  async show(@Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const key = keyOf(request)
    const body =
      isKey(key) && key.startsWith('photos/') ? await this.store.read(key, MAX_PHOTO_BYTES) : null
    if (!body) throw notFound()
    reply.header('content-type', 'image/webp')
    reply.header('cache-control', 'public, max-age=31536000, immutable')
    return body
  }

  /** Browsers ask this before sending a file to another address. */
  @Options(KEY_PATH)
  @HttpCode(204)
  allow(@Res({ passthrough: true }) reply: FastifyReply) {
    reply.header('access-control-allow-origin', '*')
    reply.header('access-control-allow-methods', 'PUT')
    reply.header('access-control-allow-headers', 'content-type')
  }

  @Put(KEY_PATH)
  async upload(@Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    reply.header('access-control-allow-origin', '*')
    const key = keyOf(request)
    const { expires, signature } = request.query as Record<string, unknown>
    const type = request.headers['content-type'] ?? ''
    if (!isKey(key) || !this.store.isSigned(key, type, String(expires), String(signature))) {
      throw new AppError('FORBIDDEN', 'This upload link does not work any more')
    }
    await this.store.publish(key, request.body as Buffer)
    return {}
  }
}
