import { createDb, type Db } from '@easybook/db'
import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common'

export const DB = Symbol('DB')
export const databaseProvider = (url: string) => ({ provide: DB, useFactory: () => createDb(url) })

@Injectable()
export class DatabaseShutdown implements OnApplicationShutdown {
  constructor(@Inject(DB) private readonly db: Db) {}

  async onApplicationShutdown() {
    await this.db.$client.end({ timeout: 5 })
  }
}
