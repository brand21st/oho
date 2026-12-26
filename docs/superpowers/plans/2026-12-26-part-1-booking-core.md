# Booking Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A tested API where owners set up rooms and prices, guests and staff book them, and the same room can never be booked twice for one night.

**Architecture:** Pure booking rules live in `packages/domain`. `packages/db` owns the Postgres schema, row-level security and tenant transactions. `apps/api` is NestJS on Fastify, with a separate worker entry point for expiry and events.

**Tech Stack:** Node 24, pnpm 10.22, Turborepo 2.11, TypeScript 7.1, NestJS 12.7 (ESM), Fastify 5, Drizzle 0.45, postgres.js 4.3, Zod 4.6, BullMQ 6.9, ioredis 6.2, jose 6.3, Vitest 5.1, embedded-postgres 17.12.0-beta.19 (tests only)

**Spec:** `docs/superpowers/specs/2026-12-26-easybook-stage-1-design.md`, sections 5 to 8 and 14. Order of parts: `docs/superpowers/plans/2026-12-26-stage-1-roadmap.md`.

## Global Constraints

- Pin the exact versions resolved at install; commit `pnpm-lock.yaml`.
- Money is an integer number of paise. Fields end in `Paise`. No floating-point money.
- Stay dates are `YYYY-MM-DD` strings in Asia/Kolkata. Timestamps are UTC. A stay covers check-in up to, but not including, check-out.
- Current time comes only from an injected `Clock`, never `Date.now()` inside rules or services.
- Every tenant-owned table has `tenant_id` with row-level security enabled and forced. The API's database role is `NOBYPASSRLS`.
- Browsers never query Supabase tables.
- Everything that changes `unit_nights` first takes the property lock.
- Default limits: payment hold 30 minutes; owner reply 12 hours; payment after approval 2 hours. Editable per property.
- Nest constructor parameters always use explicit `@Inject(Token)`, so nothing depends on emitted decorator metadata.
- No GST rate appears in production code or migrations. Tests use clearly made-up rates.
- The product name is read only from `packages/contracts/src/brand.ts`.
- Errors return `{ code, message }` using codes from Task 1.
- All designs, text and names are original to EasyBook.

## Review Focus

1. **Guest retries after a network timeout:** gets the original booking, not a second one (Task 7).
2. **One guest leaves the day another arrives:** both bookings are allowed (Tasks 3 and 7).
3. **Booking just after midnight in India while the server's UTC date is still yesterday:** "today" means the Indian date (Task 1).
4. **Owner removes a room that has future bookings:** refused, with the affected bookings listed (Task 6).
5. **Confirmation arrives just as the hold expires:** confirms if the room is free; otherwise reports `ROOM_GONE` and never displaces another guest (Task 8).

## Decisions made in this plan

- One booking contains one room type, with a quantity. A guest wanting two different room types makes two bookings.
- "Weekend" means Friday and Saturday nights by default; owners can change the days.
- A stay is at most 90 nights and starts at most 500 days ahead.
- `free until N days before` includes the whole Indian calendar day N days before check-in.
- Payment, WhatsApp code checks and refunds arrive in later parts. Here, confirmation is an internal service method and is not reachable from public endpoints.

## File Structure

```
package.json  pnpm-workspace.yaml  turbo.json  tsconfig.base.json  .gitignore  .env.example
.github/workflows/ci.yml
packages/
  contracts/src/   brand.ts  errors.ts  roles.ts  schemas.ts  index.ts
  domain/src/      dates.ts  pricing.ts  allocation.ts  booking-status.ts  cancellation.ts  index.ts
  db/
    migrations/    0001_schema.sql  0002_security.sql
    src/           schema.ts  client.ts  migrate.ts  index.ts
    test/          global-setup.ts  test-db.ts  security.test.ts
apps/api/
  src/
    main.ts  worker.ts  app.module.ts
    common/        clock.ts  error.filter.ts  zod.pipe.ts
    identity/      auth.guard.ts  permissions.ts  tenants.controller.ts
    properties/    properties.service.ts  properties.controller.ts
    availability/  inventory.repo.ts  availability.service.ts
    bookings/      hold.service.ts  lifecycle.service.ts  staff-bookings.service.ts
                   public.controller.ts  staff.controller.ts
    events/        publisher.ts  outbox.service.ts  events.controller.ts
  test/            helpers.ts and one *.test.ts per task
```

---

### Task 1: Workspace, shared contracts and dates

**Files:**
- Create: root config files, `packages/contracts/**`, `packages/domain/src/dates.ts`
- Test: `packages/domain/test/dates.test.ts`, `packages/contracts/test/roles.test.ts`

**Interfaces:**
- Produces from `@easybook/contracts`:
  - `BRAND = { name: 'EasyBook' }`
  - `class AppError extends Error { code: ErrorCode; status: number; details?: unknown }`
  - `ErrorCode`: `ROOM_UNAVAILABLE` 409, `ROOM_GONE` 409, `INVALID_TRANSITION` 409, `UNIT_IN_USE` 409, `IDEMPOTENCY_MISMATCH` 409, `INVALID_STAY` 422, `TOO_MANY_GUESTS` 422, `TAX_NOT_CONFIGURED` 422, `NOT_FOUND` 404, `UNAUTHENTICATED` 401, `FORBIDDEN` 403
  - `Role = 'owner' | 'manager' | 'front_desk' | 'housekeeping'`
  - `Permission = 'property.edit' | 'rates.edit' | 'calendar.view' | 'booking.manage' | 'booking.override' | 'unit.block' | 'unit.status' | 'team.manage'`
  - `can(role: Role, permission: Permission): boolean`
- Produces from `@easybook/domain`:
  - `type LocalDate = string`
  - `indiaToday(now: Date): LocalDate`
  - `addDays(date: LocalDate, days: number): LocalDate`
  - `stayNights(checkIn: LocalDate, checkOut: LocalDate): LocalDate[]`
  - `assertBookableStay(checkIn, checkOut, today): void`, throwing `INVALID_STAY`

- [ ] **Step 1: Create the workspace.** Root scripts: `build`, `test`, `typecheck`, `lint`, each through `turbo run`. TypeScript is strict ESM with `experimentalDecorators`. `.gitignore` covers `node_modules`, `dist`, `.next`, `.turbo`, `.env*` except `.env.example`.
- [ ] **Step 2: Write the failing tests.**

```ts
test('uses the Indian date after midnight IST', () => {
  expect(indiaToday(new Date('2027-01-01T18:45:00Z'))).toBe('2027-01-02')
})
test('check-out night is not included', () => {
  expect(stayNights('2027-02-27', '2027-03-01')).toEqual(['2027-02-27', '2027-02-28'])
})
test('stay limits', () => {
  const ok = (a: string, b: string) => () => assertBookableStay(a, b, '2027-01-02')
  expect(ok('2027-01-02', '2027-01-03')).not.toThrow()
  for (const [a, b] of [
    ['2027-01-01', '2027-01-03'],            // past
    ['2027-01-05', '2027-01-05'],            // no nights
    ['2027-01-05', addDays('2027-01-05', 91)],
    [addDays('2027-01-02', 501), addDays('2027-01-02', 502)],
    ['2027-02-30', '2027-03-02'],            // not a real date
  ]) expect(ok(a, b)).toThrow(expect.objectContaining({ code: 'INVALID_STAY' }))
})
test('roles', () => {
  expect(can('front_desk', 'booking.manage')).toBe(true)
  expect(can('front_desk', 'booking.override')).toBe(false)
  expect(can('manager', 'team.manage')).toBe(false)
  expect(can('housekeeping', 'unit.status')).toBe(true)
  expect(can('housekeeping', 'calendar.view')).toBe(false)
})
```

- [ ] **Step 3: Run `pnpm test`.** Expected: FAIL, functions not found.
- [ ] **Step 4: Implement.** Owner has every permission. Manager has all except `team.manage`. Front desk has `calendar.view`, `booking.manage`, `unit.block`, `unit.status`. Housekeeping has `unit.status`.
- [ ] **Step 5: Run `pnpm test && pnpm typecheck`.** Expected: PASS.
- [ ] **Step 6: Commit** `feat: add workspace, contracts and date rules`.

### Task 2: Price and tax calculation

**Files:**
- Create: `packages/domain/src/pricing.ts`
- Test: `packages/domain/test/pricing.test.ts`

**Interfaces:**
- Consumes: `LocalDate`, `stayNights`, `AppError`
- Produces:

```ts
interface RatePlan {
  basePaise: number; weekendPaise: number | null; weekendDays: number[] // 0 = Sunday
  includedAdults: number; maxAdults: number; maxChildren: number        // per room
  extraAdultPaise: number; extraChildPaise: number                      // per night
  minNights: number; overrides: Record<LocalDate, number>
}
interface TaxSlab { fromPaise: number; toPaise: number | null; rateBps: number; effectiveFrom: LocalDate }
interface StayRequest { checkIn: LocalDate; checkOut: LocalDate; quantity: number; adults: number; children: number }
interface NightPrice { night: LocalDate; amountPaise: number; taxPaise: number }
interface Quote { nights: NightPrice[]; subtotalPaise: number; taxPaise: number; totalPaise: number }
quoteStay(plan: RatePlan, stay: StayRequest,
  tax: { registered: boolean; slabs: TaxSlab[] },
  options?: { nightlyOverridePaise?: number; ignoreMinNights?: boolean }): Quote
```

- [ ] **Step 1: Write the failing tests** using base ₹2,500, weekend ₹3,000, 2 included adults, extra adult ₹500, and made-up slabs of 10% up to ₹2,999.99 and 20% from ₹3,000:

| Test | Expected |
|---|---|
| Thu 2027-01-07 to Sat 2027-01-09, 2 adults, unregistered | nights 250000 and 300000; tax 0; total 550000 |
| Same stay, registered | tax 25000 + 60000; total 635000 |
| Override 400000 on 2027-01-08 | that night is 400000 |
| 1 room, 3 adults, Thursday | night is 300000 and uses the 20% slab |
| 2 rooms, 4 adults, Thursday | night is 500000; slab chosen from 250000 per room, so tax 50000 |
| Amount 333 paise at 10% | tax 33 (round half up to a paisa) |
| Over `maxAdults * quantity` or `maxChildren * quantity` | `TOO_MANY_GUESTS` |
| Shorter than `minNights` | `INVALID_STAY`; allowed with `ignoreMinNights` |
| Registered with no slab for a night | `TAX_NOT_CONFIGURED` |
| Two slab versions with different `effectiveFrom` | each night uses the latest version in force |

- [ ] **Step 2: Run `pnpm --filter @easybook/domain test`.** Expected: FAIL.
- [ ] **Step 3: Implement `quoteStay`.** Price order: nightly override, date override, weekend, base. Extra adults are `max(0, adults - includedAdults * quantity)`. `nightlyOverridePaise` replaces the whole per-room price, including extras. Choose the slab from `floor(nightTotal / quantity)`; apply the rate to the night total.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add stay pricing and tax calculation`.

### Task 3: Room allocation

**Files:**
- Create: `packages/domain/src/allocation.ts`
- Test: `packages/domain/test/allocation.test.ts`

**Interfaces:**
- Consumes: `LocalDate`
- Produces:

```ts
interface MovableStay { bookingId: string; nights: LocalDate[]; candidateUnitIds: string[]; unitIds: string[] }
interface AllocationInput {
  request: { nights: LocalDate[]; candidateUnitIds: string[]; mode: 'any' | 'all'; quantity: number }
  fixed: Array<{ unitId: string; night: LocalDate }>
  movable: MovableStay[]
}
interface Allocation { unitIds: string[]; moves: Array<{ bookingId: string; unitIds: string[] }> }
allocate(input: AllocationInput): Allocation | null
```

- [ ] **Step 1: Write the failing tests.**
  - Free unit: chosen, with `moves: []`.
  - Back-to-back: A holds nights 1 and 2; request for night 3 on the same unit succeeds.
  - Rearrange: units U1, U2. Movable A on U1 night 1, movable B on U2 night 3. Request nights 1 to 3 succeeds with exactly one move, and no unit has two stays on a night.
  - The same case with A and B fixed returns `null`.
  - `all` needs every candidate free and never returns only some.
  - `quantity: 2` returns two different units.
  - A full night returns `null`.
  - Property test, 500 seeded random cases with up to 5 units and 8 nights: any result has no overlap, uses only candidate units and keeps every movable stay. Where the search limit was not reached, `null` agrees with a brute-force solver.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement `allocate`.**
  1. Try a direct fit without moving anyone, using the lowest unit ID for stable results.
  2. Otherwise return `null` early if any night lacks capacity.
  3. Otherwise backtrack over the request and movable stays that overlap it directly or through other stays. Try each stay's current unit first. Place the stay with the fewest options next.
  4. Stop after 20,000 steps and return `null`. This may refuse a rare possible booking but never creates an overlap.
- [ ] **Step 4: Run the tests.** Expected: PASS in under 10 seconds.
- [ ] **Step 5: Commit** `feat: add room allocation`.

### Task 4: Booking status and cancellation rules

**Files:**
- Create: `packages/domain/src/booking-status.ts`, `packages/domain/src/cancellation.ts`
- Test: `packages/domain/test/booking-status.test.ts`, `packages/domain/test/cancellation.test.ts`

**Interfaces:**
- Produces:

```ts
type BookingStatus = 'requested' | 'awaiting_payment' | 'confirmed' | 'checked_in' | 'checked_out'
  | 'declined' | 'expired' | 'cancelled' | 'no_show'
type BookingAction = 'approve' | 'decline' | 'confirm' | 'expire' | 'cancel' | 'check_in' | 'check_out' | 'no_show'
nextStatus(from: BookingStatus, action: BookingAction): BookingStatus   // throws INVALID_TRANSITION
occupiesRoom(status: BookingStatus): boolean
type CancellationPolicy = 'free_1_day' | 'free_7_days' | 'non_refundable'
refundDue(i: { policy: CancellationPolicy; by: 'guest' | 'owner'; today: LocalDate; checkIn: LocalDate;
  paidPaise: number; firstNightWithTaxPaise: number }): number
```

- [ ] **Step 1: Write the failing tests.** Check all 72 status and action pairs against this table; every pair not listed throws.

| From | Allowed |
|---|---|
| `requested` | approve → `awaiting_payment`, decline → `declined`, expire → `expired`, cancel → `cancelled` |
| `awaiting_payment` | confirm → `confirmed`, expire → `expired`, cancel → `cancelled` |
| `expired` | confirm → `confirmed` (only used after the room is won back, Task 8) |
| `confirmed` | check_in → `checked_in`, cancel → `cancelled`, no_show → `no_show` |
| `checked_in` | check_out → `checked_out` |

  Rooms are occupied in `awaiting_payment`, `confirmed`, `checked_in` and `checked_out`.

  Refunds with paid 500000, first night 280000, check-in 2027-02-10:

| Case | Refund |
|---|---|
| `free_1_day`, guest, 2027-02-09 | 500000 |
| `free_1_day`, guest, 2027-02-10 | 220000 |
| `free_7_days`, guest, 2027-02-03 / 2027-02-04 | 500000 / 220000 |
| Late, but paid only 100000 | 0 |
| `non_refundable`, guest | 0 |
| Any policy, owner | 500000 |

- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement both files.**
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add booking status and refund rules`.

### Task 5: Database, tenant security and test database

**Files:**
- Create: `packages/db/**`
- Test: `packages/db/test/security.test.ts`

**Interfaces:**
- Produces from `@easybook/db`:
  - Drizzle tables from `schema.ts`; `type Tx`
  - `createDb(url: string): Db`, using `prepare: false` so it works with Supabase's transaction pooler
  - `withTenant<T>(db: Db, tenantId: string, work: (tx: Tx) => Promise<T>): Promise<T>`
  - `lockProperty(tx: Tx, propertyId: string): Promise<void>`
  - `migrate(ownerUrl: string): Promise<void>`
  - From `@easybook/db/testing`: `createTestDb(): Promise<{ app: Db; owner: Db; appUrl: string; close(): Promise<void> }>`

**Tables** (IDs are UUIDs; all except `tenants` and `tax_slabs` have `tenant_id`):

| Table | Columns beyond ID and timestamps |
|---|---|
| `tenants` | `name` |
| `members` | `user_id`, `role`, `all_properties`; unique `(tenant_id, user_id)` |
| `member_properties` | `member_id`, `property_id` |
| `properties` | `slug` unique, `name`, `kind` hotel/resort/homestay, `status` draft/in_review/changes_requested/approved/published/suspended, `booking_mode` instant/request, `payment_mode` full/deposit/at_property, `deposit_percent`, `cancellation_policy`, `gst_registered`, `hold_minutes` 30, `request_hours` 12, `approval_payment_minutes` 120, `check_in_time`, `check_out_time` |
| `units` | `property_id`, `name`, `housekeeping_status` clean/dirty/repair, `active` |
| `listings` | `property_id`, `name`, `description`, `allocation_mode` any/all, `active` |
| `listing_units` | `listing_id`, `unit_id` |
| `rate_plans` | `listing_id` unique, plus the scalar fields of `RatePlan` |
| `rate_overrides` | `listing_id`, `night`, `amount_paise`; unique `(listing_id, night)` |
| `guests` | `name`, `phone_e164`, `whatsapp_consent_at`; unique `(tenant_id, phone_e164)` |
| `bookings` | `property_id`, `listing_id`, `guest_id`, `reference` unique, `source` website/walk_in/phone, `status`, `check_in`, `check_out`, `quantity`, `adults`, `children`, `quote` jsonb, `total_paise`, `cancellation_policy`, `expires_at`, `idempotency_key`, `request_hash`, `access_token_hash`, `created_by`; unique `(property_id, idempotency_key)` |
| `booking_units` | `booking_id`, `unit_id`, `pinned` |
| `unit_blocks` | `property_id`, `unit_id`, `starts_on`, `ends_on`, `reason` |
| `unit_nights` | `property_id`, `unit_id`, `night`, `booking_id`, `block_id`; **primary key `(unit_id, night)`**; exactly one of booking or block |
| `outbox` | `property_id`, `type`, `payload` jsonb, `published_at` |
| `audit_log` | `actor_user_id`, `action`, `entity_type`, `entity_id`, `data` jsonb |
| `tax_slabs` | fields of `TaxSlab`; readable by the API, writable only by the migration owner |

Foreign keys between tenant tables include `tenant_id`, so a row cannot point to another tenant's record.

- [ ] **Step 1: Build the test database.** Vitest global setup starts one embedded Postgres 17 on a free port, migrates a template database and stops it afterwards. `createTestDb` clones the template for each test file, so files run in parallel. If `TEST_DATABASE_URL` is set, use that server instead.
- [ ] **Step 2: Write the failing security tests.**
  - With tenant A set, selecting, updating or deleting tenant B's rows affects 0 rows, for every table with `tenant_id`. Read the table list from `information_schema`, so new tables are covered automatically.
  - Inserting a row with tenant B's ID while A is set fails.
  - With no tenant set, every tenant table returns 0 rows.
  - The tenant value does not leak to the next query on the same connection.
  - The app role has neither `rolbypassrls` nor `rolsuper`.
  - Two rows with the same `(unit_id, night)` fail with code `23505`.
  - A booking in tenant A cannot reference tenant B's property.
- [ ] **Step 3: Run `pnpm --filter @easybook/db test`.** Expected: FAIL.
- [ ] **Step 4: Implement the migrations and client.** Policy for reads and writes: `tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid`. `withTenant` calls `set_config('app.tenant_id', $1, true)` inside its transaction. `lockProperty` uses `pg_advisory_xact_lock(hashtextextended(propertyId, 0))`.

  Some lookups happen before the tenant is known. Allow only these `SECURITY DEFINER` functions, each with a fixed `search_path` and execute permission for the app role only:

| Function | Returns |
|---|---|
| `create_tenant(user_id uuid, name text)` | tenant ID, with the user as owner |
| `memberships_for(user_id uuid)` | tenant, member, role, all_properties |
| `resolve_published_property(slug text)` | tenant ID and property ID, only when `published` |
| `resolve_booking_token(token_hash text)` | tenant ID and booking ID |
| `due_expiries(now timestamptz, max int)` | tenant, property and booking IDs |
| `claim_outbox(max int)` | unpublished rows, using `FOR UPDATE SKIP LOCKED` |
| `mark_outbox_published(ids uuid[])` | nothing |

- [ ] **Step 5: Run the tests.** Expected: PASS.
- [ ] **Step 6: Commit** `feat: add database schema and tenant isolation`.

### Task 6: API, login, properties and rooms

**Files:**
- Create: `apps/api/src/main.ts`, `app.module.ts`, `common/**`, `identity/**`, `properties/**`, `apps/api/test/helpers.ts`; request schemas in `packages/contracts/src/schemas.ts`
- Test: `apps/api/test/identity.test.ts`, `apps/api/test/properties.test.ts`

**Interfaces:**
- Consumes: Tasks 1, 2 and 5
- Produces:
  - `Clock { now(): Date }`, with tokens `CLOCK` and `DB`
  - `Actor = { userId: string; tenantId: string; role: Role; propertyIds: string[] | 'all' }`
  - `@RequirePermission(permission)`; `assertPropertyAccess(actor, propertyId)`, which throws `NOT_FOUND`
  - `PropertiesService` methods matching the endpoints
  - Test helpers: `startTestApp({ now })`, `signToken(userId)`, `seedHotel({ units, status?, bookingMode? })`, `seedHomestay({ rooms })`

| Endpoint | Permission |
|---|---|
| `GET /api/health` | public |
| `POST /api/tenants` | signed in |
| `GET, POST /api/properties`, `GET, PATCH /api/properties/:id` | `property.edit` to change |
| `POST /api/properties/:id/units`, `PATCH, DELETE /api/units/:id` | `property.edit` |
| `PATCH /api/units/:id/housekeeping` | `unit.status` |
| `POST /api/properties/:id/listings`, `PATCH /api/listings/:id` | `property.edit` |
| `PUT /api/listings/:id/rates`, `PUT /api/listings/:id/rate-overrides` | `rates.edit` |

The bearer token is a Supabase JWT, checked with `jose` against `SUPABASE_JWKS_URL`, `issuer` and audience `authenticated`. An `X-Tenant-Id` header picks the tenant when a user belongs to several.

- [ ] **Step 1: Write the failing tests.**
  - No token, expired token and wrong issuer each return 401 `UNAUTHENTICATED`.
  - A correctly signed token that contains a `client_id` claim returns 401 `UNAUTHENTICATED`. Such tokens belong to connected apps, not to people signed in to EasyBook.
  - A new user creates a tenant and becomes its owner.
  - Another tenant's property ID returns 404, not 403.
  - A manager limited to property P1 gets 404 for P2 and does not see it in the list.
  - Housekeeping can change room status but gets 403 when creating a listing.
  - Creating a hotel, 8 units and a "Deluxe Room" listing returns `unitCount: 8`.
  - A listing cannot include a unit from another property.
  - Deleting a unit with a future booking returns 409 `UNIT_IN_USE` with booking references in `details`; the same applies to deactivating it or removing it from that listing.
  - `status` in a PATCH body is rejected with 422, so an owner cannot approve themselves.
  - Creating a property writes one `audit_log` row.
- [ ] **Step 2: Run `pnpm --filter @easybook/api test`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Schemas are strict and reject unknown fields. Unit changes take the property lock before checking for future bookings. Test tokens come from a locally generated key pair served through an injected key set.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add authenticated property and room API`.

### Task 7: Availability and guest holds

**Files:**
- Create: `apps/api/src/availability/**`, `bookings/hold.service.ts`, `bookings/public.controller.ts`
- Test: `apps/api/test/availability.test.ts`, `holds.test.ts`, `concurrency.test.ts`

**Interfaces:**
- Consumes: `allocate`, `quoteStay`, `assertBookableStay`, `withTenant`, `lockProperty`
- Produces:
  - `InventoryRepo.load(tx, propertyId, from, to): Promise<InventorySnapshot>`
  - `InventoryRepo.apply(tx, bookingId, nights, allocation): Promise<void>`
  - `InventoryRepo.release(tx, bookingId, fromNight?: LocalDate): Promise<void>`
  - `InventoryRepo.expireDue(tx, propertyId, now): Promise<string[]>`
  - `AvailabilityService.search(slug, stay): Promise<Array<{ listingId: string; name: string; available: boolean; quote: Quote | null; reason?: ErrorCode }>>`
  - `HoldService.create(slug, input, idempotencyKey): Promise<{ bookingId; reference; accessToken; status; expiresAt; quote }>`

| Endpoint | Notes |
|---|---|
| `GET /api/public/properties/:slug` | published only |
| `GET /api/public/properties/:slug/availability` | `checkIn, checkOut, adults, children, quantity`; `Cache-Control: no-store` |
| `POST /api/public/properties/:slug/bookings` | needs an `Idempotency-Key` header |
| `GET /api/public/bookings/:token` | guest's own booking |

- [ ] **Step 1: Write the failing tests.**
  - **50 simultaneous requests for the last room: exactly 1 succeeds, 49 return `ROOM_UNAVAILABLE`, and one booking exists.**
  - 50 mixed whole-home and single-room requests leave no shared unit and night.
  - Whole-home booked: each room is unavailable for those nights. One room booked: whole home is unavailable.
  - Check-out and check-in on the same day both succeed on a one-room property.
  - The same idempotency key sent 10 times at once returns one booking ID; the same key with different details returns `IDEMPOTENCY_MISMATCH`.
  - Availability and hold creation agree in the rearranging case from Task 3; moved bookings keep their dates and price.
  - A price sent by the guest is rejected with 422.
  - An instant hold expires exactly 30 minutes after the test clock. A `request` property returns `requested`, with no `unit_nights` rows and a 12-hour expiry.
  - An expired hold does not block a new one, even when the worker has not run.
  - Draft, in-review, approved-but-unpublished and suspended properties return 404 for all public endpoints.
  - No response contains another guest's name, phone or booking ID.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement `HoldService.create`** in one tenant transaction:
  1. Lock the property.
  2. Return the stored booking if the idempotency key exists and `request_hash` matches.
  3. Expire due holds.
  4. Load inventory and allocate. Movable stays are unpinned `awaiting_payment` or `confirmed` bookings in `any` mode with check-in after today.
  5. Price the stay on the server.
  6. Insert or update the guest, then insert the booking, units, nights and a `booking.created` outbox row.

  Map database error `23505` on `unit_nights` to `ROOM_UNAVAILABLE`. References look like `EB-7K3M9Q`, without 0, O, 1 or I. The access token is an HMAC-SHA-256 of the booking ID using `BOOKING_TOKEN_SECRET`, so a retry can return the same token; only its SHA-256 hash is stored.
- [ ] **Step 4: Run the tests, then run `concurrency.test.ts` 10 times.** Expected: PASS every time.
- [ ] **Step 5: Commit** `feat: add live availability and guest holds`.

### Task 8: Booking lifecycle and expiry

**Files:**
- Create: `apps/api/src/bookings/lifecycle.service.ts`, `apps/api/src/bookings/staff.controller.ts`
- Test: `apps/api/test/lifecycle.test.ts`

**Interfaces:**
- Consumes: `nextStatus`, `refundDue`, `InventoryRepo`
- Produces:

```ts
class LifecycleService {
  approve(actor: Actor, bookingId: string): Promise<Booking>
  decline(actor: Actor, bookingId: string): Promise<Booking>
  cancelByStaff(actor: Actor, bookingId: string, paidPaise: number): Promise<{ booking: Booking; refundPaise: number }>
  cancelByGuest(token: string, paidPaise: number): Promise<{ booking: Booking; refundPaise: number }>
  checkIn(actor: Actor, bookingId: string): Promise<Booking>
  checkOut(actor: Actor, bookingId: string): Promise<Booking>
  noShow(actor: Actor, bookingId: string): Promise<Booking>
  confirm(tenantId: string, bookingId: string): Promise<Booking>  // internal; throws ROOM_GONE
  expireDue(limit: number): Promise<number>
}
```

Staff endpoints are `POST /api/bookings/:id/{approve,decline,cancel,check-in,check-out,no-show}` with `booking.manage`. Guests use `POST /api/public/bookings/:token/cancel`. In this part both endpoints pass `paidPaise: 0`; Part 4 supplies the recorded payments.

- [ ] **Step 1: Write the failing tests.**
  - Approving a request holds a room and sets expiry to 2 hours. If the room has gone, it returns `ROOM_GONE` and the booking stays `requested`.
  - Two requests for the last room approved together: exactly one succeeds.
  - `confirm` clears `expires_at`; calling it twice gives the same result and one event.
  - `confirm` after expiry wins the room back if free; if another guest has it, it throws `ROOM_GONE` and leaves the other booking unchanged.
  - `confirm` and `expireDue` run together 50 times: every booking ends confirmed with nights, never confirmed without them.
  - Cancel, expire and no-show free future nights. No-show keeps the first night.
  - Check-in pins the units and is refused before the check-in date. Early check-out frees the remaining nights and marks the units dirty.
  - `expireDue` processes holds and unanswered requests across tenants.
  - Each change writes one outbox row and one audit row in the same transaction.
  - Front desk limited to another property gets 404.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.** Every method locks the property, then reads the booking with `FOR UPDATE`, then calls `nextStatus`.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add booking lifecycle and expiry`.

### Task 9: Staff calendar, walk-ins, moves and blocks

**Files:**
- Create: `apps/api/src/bookings/staff-bookings.service.ts`
- Modify: `apps/api/src/bookings/staff.controller.ts`
- Test: `apps/api/test/staff-bookings.test.ts`

**Interfaces:**
- Produces:

| Endpoint | Body | Permission |
|---|---|---|
| `GET /api/properties/:id/calendar?from&to` | up to 62 days; units with bookings and blocks | `calendar.view` |
| `POST /api/properties/:id/bookings` | listing, stay, guest, `source`, `confirmNow`, `unitIds?`, `nightlyOverridePaise?`, `ignoreMinNights?`, `whatsappConsent` | `booking.manage` |
| `POST /api/bookings/:id/change/preview` | `checkIn, checkOut, unitIds` → old quote, new quote, `differencePaise` | `booking.manage` |
| `POST /api/bookings/:id/change` | the same plus `expectedTotalPaise` | `booking.manage` |
| `POST /api/properties/:id/blocks`, `DELETE /api/blocks/:id` | unit, dates, reason | `unit.block` |

- [ ] **Step 1: Write the failing tests.**
  - Walk-in with `confirmNow` is confirmed at once; without it, it is held for 30 minutes.
  - Front desk using a price or minimum-stay override gets 403; a manager succeeds and an audit row stores the old and new price.
  - Choosing `unitIds` pins them, and later guest bookings do not move them.
  - Moving to an occupied room returns `ROOM_UNAVAILABLE` and leaves the booking exactly as it was.
  - Extending by a night that overlaps only the booking's own nights succeeds.
  - Preview changes nothing. A change whose `expectedTotalPaise` no longer matches returns 409 with the new quote in `details`.
  - Moving rooms without changing dates keeps the original price.
  - A checked-in booking can change rooms from tonight; past nights stay on the old room.
  - A block over a booking returns `ROOM_UNAVAILABLE`; removing a block frees its nights.
  - Without WhatsApp consent, `whatsapp_consent_at` stays null.
  - Calendar covers only allowed properties and rejects more than 62 days with 422.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement**, reusing `HoldService`'s allocation and insert steps through `InventoryRepo`.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add staff bookings, moves and blocks`.

### Task 10: Live events and worker

**Files:**
- Create: `apps/api/src/events/**`, `apps/api/src/worker.ts`
- Test: `apps/api/test/events.test.ts`, `apps/api/test/worker.redis.test.ts`

**Interfaces:**
- Produces:
  - `EventPublisher { publish(channel: string, event: LiveEvent): Promise<void>; subscribe(channel, listener): Promise<() => Promise<void>> }`, with `RedisPublisher` and `MemoryPublisher`
  - `LiveEvent = { id: string; type: 'booking.changed' | 'inventory.changed' | 'unit.changed'; propertyId: string; bookingId?: string; from?: LocalDate; to?: LocalDate }`
  - `OutboxService.publishPending(limit: number): Promise<number>`
  - `GET /api/properties/:id/events` for staff with `calendar.view`
  - `GET /api/public/properties/:slug/events`, sending only `inventory.changed` with dates
  - `GET /api/public/bookings/:token/events`, sending only that booking's changes

- [ ] **Step 1: Write the failing tests.**
  - Creating a hold reaches a second connected staff client within 1 second.
  - The public property stream never contains `bookingId`.
  - A staff member without access to the property gets 404.
  - If publishing fails, the row stays unpublished and the next run sends it.
  - Two workers running together publish 100 rows without losing any. Duplicates are allowed after a crash and carry the same `id`.
  - Closing the connection removes its subscription.
  - A stream closes when the staff token expires.
  - Redis test: a published event travels between two API instances. It is skipped with a visible message when `REDIS_URL` is missing, and CI always runs it.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.** Send a comment line every 25 seconds so Cloudflare keeps the stream open. Set `Cache-Control: no-store` and `X-Accel-Buffering: no`. The worker publishes pending events every 250 ms and also runs these BullMQ jobs: a delayed expiry job per hold and a one-minute `expireDue` sweep. The worker creates the delayed job while publishing `booking.created` or an approval, so a Redis failure cannot lose a booking.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add live events and background worker`.

### Task 11: CI, protection and full journey

**Files:**
- Create: `.github/workflows/ci.yml`, `apps/api/test/journey.test.ts`, `apps/api/scripts/bench.ts`, `README.md`
- Modify: `apps/api/src/main.ts`, `apps/api/src/app.module.ts`, `.env.example`

**Interfaces:**
- Consumes: every earlier task

- [ ] **Step 1: Write the failing tests.**
  - Full journey through HTTP: sign up → hotel with 2 rooms → rates → test-only publish → guest hold → internal confirm → check-in → early check-out → room free again.
  - The 11th booking attempt from one IP address within a minute returns 429; availability allows 120 a minute.
  - An unexpected error returns `{ code: 'INTERNAL', message }` without a stack trace, SQL or personal details.
  - Logs do not contain guest phone numbers, access tokens or authorization headers.
  - The app refuses to start, and names the setting, when a required environment value is missing.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.** Use `@fastify/rate-limit`, and trust proxy headers only when `TRUST_PROXY=true`. `.env.example` lists `DATABASE_URL`, `DATABASE_OWNER_URL`, `REDIS_URL`, `SUPABASE_JWKS_URL`, `SUPABASE_ISSUER`, `BOOKING_TOKEN_SECRET`, `TRUST_PROXY` and `PORT`, without real values.
- [ ] **Step 4: Add CI.** Run lint, typecheck, domain tests, database tests and API tests as separate parallel jobs. The API job has a Redis service and sets `REDIS_URL`.
- [ ] **Step 5: Add the benchmark.** `pnpm --filter @easybook/api bench` seeds 20 properties of 20 rooms at 70% full, then measures 500 availability searches and 200 holds for no more than 60 seconds. It prints the 95th percentile against 300 ms and 500 ms. Record results in `README.md` as local figures; Part 7 measures the real server.
- [ ] **Step 6: Run `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build`.** Expected: all PASS.
- [ ] **Step 7: Commit** `feat: add CI, request limits and journey tests`.

---

## Finished when

- Every test passes on this Windows PC without Docker, and in CI with Redis.
- The 50-guest test passes 10 times in a row.
- The security test covers every tenant table automatically.
- No public endpoint can confirm a booking or publish a property.
