import { AppError, type Permission, type Role } from '@easybook/contracts'
import { idSchema } from '@easybook/contracts/schemas'
import { type Db, schema, withTenant } from '@easybook/db'
import {
  applyDecorators,
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
  UseGuards,
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { eq, sql } from 'drizzle-orm'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { errors, type JWTPayload, type JWTVerifyGetKey, jwtVerify } from 'jose'
import { CLOCK, type Clock } from '../common/clock.js'
import type { ApiConfig } from '../common/config.js'
import { DB } from '../common/database.js'
import { CONFIG, KEY_SET } from '../common/tokens.js'
import { type Actor, assertCan } from './actor.js'

const PERMISSION = 'permission'
type SignedInRequest = FastifyRequest & { userId?: string; email?: string | null; actor?: Actor }

/** For people signed in, with or without a business. */
export const SignedIn = () => UseGuards(AuthGuard)
/** For members of a business whose role allows this. Access to one property is checked later. */
export const RequirePermission = (permission: Permission) =>
  applyDecorators(SetMetadata(PERMISSION, permission), UseGuards(AuthGuard))

const request = (context: ExecutionContext) => context.switchToHttp().getRequest<SignedInRequest>()
export const CurrentUser = createParamDecorator((_, context) => request(context).userId)
/** From the login itself, never from details people can change themselves. */
export const CurrentEmail = createParamDecorator((_, context) => request(context).email)
export const CurrentActor = createParamDecorator((_, context) => request(context).actor)

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(CONFIG) private readonly config: ApiConfig,
    @Inject(KEY_SET) private readonly keySet: JWTVerifyGetKey,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    context.switchToHttp().getResponse<FastifyReply>().header('cache-control', 'no-store')
    const incoming = request(context)
    const { userId, email, expiresAt } = await this.readToken(incoming.headers.authorization)
    incoming.userId = userId
    incoming.email = email
    const permission = this.reflector.get<Permission | undefined>(PERMISSION, context.getHandler())
    if (permission) {
      const actor = await this.findActor(userId, expiresAt, incoming.headers['x-tenant-id'])
      assertCan(actor, permission)
      incoming.actor = actor
    }
    return true
  }

  private async readToken(
    header = '',
  ): Promise<{ userId: string; email: string | null; expiresAt: Date }> {
    const token = /^Bearer (\S+)$/i.exec(header)?.[1]
    const refused = () => new AppError('UNAUTHENTICATED', 'Sign in to continue')
    if (!token) throw refused()
    let claims: JWTPayload
    try {
      const { payload } = await jwtVerify(token, this.keySet, {
        issuer: this.config.supabaseIssuer,
        audience: 'authenticated',
        algorithms: ['ES256', 'RS256', 'EdDSA'],
        requiredClaims: ['exp', 'sub'],
        currentDate: this.clock.now(),
      })
      claims = payload
    } catch (error) {
      // Not being able to fetch the keys is our problem, not a bad login.
      if (!(error instanceof errors.JOSEError) || error instanceof errors.JWKSTimeout) throw error
      if (error.code === 'ERR_JOSE_GENERIC') throw error
      throw refused()
    }
    // Tokens with a client ID belong to connected apps, not to a person using EasyBook.
    const isPerson = !('client_id' in claims) && claims.is_anonymous !== true
    if (!isPerson || !idSchema.safeParse(claims.sub).success) throw refused()
    const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : ''
    return {
      userId: claims.sub as string,
      email: email || null,
      expiresAt: new Date((claims.exp as number) * 1000),
    }
  }

  private async findActor(
    userId: string,
    tokenExpiresAt: Date,
    chosen: string | string[] | undefined,
  ): Promise<Actor> {
    const memberships = await this.db.execute<{
      tenant_id: string
      member_id: string
      role: Role
      all_properties: boolean
    }>(sql`select * from memberships_for(${userId})`)
    if (!chosen && memberships.length > 1) {
      throw new AppError('VALIDATION_FAILED', 'Choose a business with the X-Tenant-Id header')
    }
    const member = chosen ? memberships.find((m) => m.tenant_id === chosen) : memberships[0]
    if (!member) throw new AppError('FORBIDDEN', 'You are not a member of this business')
    const actor = { userId, tenantId: member.tenant_id, role: member.role, tokenExpiresAt }
    if (member.all_properties || member.role === 'owner') return { ...actor, propertyIds: 'all' }
    const { memberProperties } = schema
    const rows = await withTenant(this.db, member.tenant_id, (tx) =>
      tx
        .select({ id: memberProperties.propertyId })
        .from(memberProperties)
        .where(eq(memberProperties.memberId, member.member_id)),
    )
    return { ...actor, propertyIds: rows.map((row) => row.id) }
  }
}
