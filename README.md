# EasyBook

Commission-free booking for Indian hotels and homestays: a guest website, an API that never books one room twice, and a worker for timed jobs.

## Start

You need Node 24, pnpm 10.22 and Redis (Memurai on Windows) on port 6379. Docker is not needed.

```
pnpm install
pnpm dev
pnpm seed
```

`pnpm dev` starts Postgres, the API (port 4000), the worker and the website (port 3000). `pnpm seed` adds 24 demo stays; run it while `pnpm dev` is running. Local work needs no settings. `.env.example` lists what production needs.

## Folders

| Folder               | What it holds                                                                          |
| -------------------- | -------------------------------------------------------------------------------------- |
| `apps/web`           | Guest website (Next.js)                                                                |
| `apps/api`           | API and worker (NestJS on Fastify)                                                     |
| `packages/domain`    | Rules without a database: dates, prices, room choice, booking steps, refunds           |
| `packages/db`        | Tables, migrations, access rules, demo stays                                           |
| `packages/contracts` | Names, errors and input checks shared by all                                           |
| `packages/whatsapp`  | WhatsApp Cloud API client                                                              |
| `docs/superpowers`   | Designs, plans and the [roadmap](docs/superpowers/plans/2026-12-26-stage-1-roadmap.md) |

## How a room stays yours

- `unit_nights` has one row for each room and night. Its primary key makes a double booking impossible.
- Everything that changes it first takes the property's lock, so bookings for one property wait their turn.
- An unpaid hold ends after 30 minutes and a request after 12 hours, unless the owner sets another time. The worker frees the room, and searches ignore holds that ran out even when the worker is off.
- No public address can confirm a booking or publish a property. Confirming waits for payments, which are not built yet.
- Each change saves an event in the same transaction. The worker sends it to open screens through Redis.

## Checks

```
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm e2e
pnpm --filter @easybook/api bench
```

Tests start their own Postgres and use Redis database 5. Set `TEST_REDIS_URL` to use another. They remove only the keys they made.

## Speed

Measured on a local Windows PC on 28 December 2026, with 20 properties of 20 rooms, 70% full, and 10 calls at a time. Part 7 measures the real server.

|                             | 95% within | Limit  |
| --------------------------- | ---------- | ------ |
| 500 searches for free rooms | 87 ms      | 300 ms |
| 200 holds                   | 90 ms      | 500 ms |
