# Stays Landing Page, Stack Setup and Demo Data

Date: 2026-12-26
Status: **Draft, waiting for client approval.** Nothing in it has been built.

> **For agentic workers:** after approval, use superpowers:executing-plans or superpowers:subagent-driven-development, task by task.

## Goal

Run one command and see a working page of demo hotels, resorts and homestays in the browser. The page is browsed the way guests know from Airbnb, and its data comes from the real API and database.

**[client]** NestJS, Next.js, BullMQ, Redis, Fastify; seed data; property listing landing page in Airbnb style.
**[call]** = chosen by the designer and can be changed.

## What this changes in the approved design

1. **The marketplace moves forward.** The main design puts it in stage 3. This builds its first page now: browsing only, without booking.
2. **Main domain [call].** `/` becomes the guest listing page. The page that sells EasyBook to owners (additions design, section D, still a draft) moves to `/for-hotels`.
3. **"Airbnb style" [call]** means the browsing pattern: search at the top, type filter, photo-first cards in a grid. Name, colours, fonts, icons, text and images are EasyBook's own, because the approved design lists "looks like a copy of Airbnb" as a failure.

## Approaches

- **A. Thin slice on the real foundation (recommended).** Build the database (Part 1 Task 5) and the API's base, then the listing page on top. Slower to the first screen, but all of it is kept.
- **B. Page first, with data in a file.** Quickest to look at. The API and seed are then written twice, and BullMQ and Redis would do nothing.
- **C. Finish Part 1, then Part 3, then this.** Least rework, but nothing is visible for a long time.

## What guests see

```
+------------------------------------------------------------------+
| EasyBook                                     [List your property] |
|                                                                  |
|  Stay somewhere with a name, not a number.                       |
|  [ Where to?            | Guests  - 2 +            | Search ]    |
|                                                                  |
|  All   Hotels   Resorts   Homestays              24 stays        |
|  +-----------+  +-----------+  +-----------+  +-----------+      |
|  |  photo    |  |  photo    |  |  photo    |  |  photo    |      |
|  |  o o o    |  |           |  |           |  |           |      |
|  +-----------+  +-----------+  +-----------+  +-----------+      |
|  Name           Name           Name           Name               |
|  Homestay ·     Resort ·       Hotel ·        Homestay ·         |
|  Wayanad        Munnar         Fort Kochi     Varkala            |
|  From ₹2,500 + taxes                                             |
+------------------------------------------------------------------+
Phone: one column. Search collapses to one row that opens a full-width panel.
Card click: /stays/{slug} with gallery, about, amenities, rooms and prices.
```

- Palette and fonts are those already chosen in Part 3: ink `#12372A`, paper `#FBFAF5`, marigold `#E8A317` (never for text on paper), Bricolage Grotesque and Instrument Sans, self-hosted. The `ui-ux-pro-max` search suggested aurora gradients and a Thai font, which do not fit, so only its accessibility, image and Next.js rules are used.
- Search values live in the URL: `where`, `guests`, `kind`. Back and shared links work.
- No star ratings, review counts or "guest favourite" labels: there are no real reviews.
- No date search yet. Free rooms can only be answered correctly by the availability engine (Part 1 Task 7). The date field arrives with it.
- The property page has no Book button yet. It says "Online booking opens soon".
- A thin "Demo data" strip shows whenever the API reports demo stays.

## Stack

Versions checked on npm on 2026-12-26. Exact versions are pinned.

| Package | Version | Used for |
|---|---|---|
| `next`, `react` | 16.5.3, 19.3.1 | `apps/web` |
| `tailwindcss` | 4.3.5 | Styling |
| `@nestjs/core`, `@nestjs/platform-fastify` | 12.7.6 | `apps/api`; brings Fastify 5.12.10 |
| `@nestjs/bullmq`, `bullmq`, `ioredis` | 12.1.0, 6.9.2, 6.2.0 | Worker, queue, cache |
| `drizzle-orm`, `postgres` | 0.45.4, 4.3.x | Database |
| `embedded-postgres` | 17.12.0-beta.19 | Local and test database |
| `lucide-react` | 1.96.0 | Icons |

**Local services on this PC**

- **Redis:** Memurai (Redis 8.2 compatible) already runs on port 6379, so nothing is installed. Its database 0 holds 888 keys from something else. EasyBook uses database 5 with the prefix `easybook:` and never runs a flush command. Memurai here is for development only; the server will use Redis.
- **Postgres:** a server already runs on 5432, but it needs a password and may hold other projects. EasyBook starts its own on port 54329 with data in `.data/pg`, which git ignores.
- Docker is not installed and is not needed.

**What Redis and BullMQ do here**

- BullMQ job `stays.refresh` recalculates the public listing index. It runs after seeding and daily at 00:05 India time, because "From" prices cover the next 60 days.
- Redis caches listing results for 5 minutes. If Redis is down, the API reads Postgres and the page still works.

## Constraints

- Part 1's Global Constraints and Part 3's page constraints apply: paise, India dates, injected `Clock`, forced row-level security, explicit `@Inject`, `BRAND`, text in `messages/en.json`, 4.5:1 contrast, 44 px touch targets, at most 170 kB of compressed JavaScript.
- Page HTML contains no price. Prices load live, into space reserved for them.
- Only `published` properties are ever returned.
- Work happens in a separate git worktree on branch `stays-landing`, cut from `part-1-booking-core`. The other chats' uncommitted documents stay untouched.
- **This plan takes over Part 1 Task 5 and the first part of Task 6.** The other chat may do Tasks 2 to 4, which touch only `packages/domain`. It must not start Task 5 or 6.

## Files

```
packages/db/**                              as Part 1 Task 5
  migrations/0003_stays.sql                 place, amenities, photos, stay_index (Part 3's becomes 0004)
  src/dev-server.ts                         local Postgres on 54329
  seed/{properties,run}.ts
packages/contracts/src/stays.ts
apps/api/src/{main,worker,app.module}.ts
apps/api/src/common/{clock,error.filter,zod.pipe,redis}.ts
apps/api/src/stays/{stays.service,stays.controller,stays.processor}.ts
apps/web/app/{layout,page}.tsx  app/stays/[slug]/page.tsx  app/not-found.tsx
apps/web/components/stays/{search-bar,kind-filter,stay-card,stay-grid,live-price,gallery}.tsx
apps/web/messages/en.json  apps/web/public/demo/*  apps/web/public/demo/CREDITS.md
.env.example
```

## Tasks

### Task 1: Database

Do Part 1 Task 5 exactly as written, including its security tests, plus `src/dev-server.ts`.

- [ ] Write the failing tests, run them, implement, run again.
- [ ] Check: `pnpm --filter @easybook/db test` passes.
- [ ] Commit `feat: add database schema and tenant isolation`.

### Task 2: Listing data and seed

**Migration `0003_stays.sql`**

- `properties` gains `description`, `city`, `state`, `amenities text[]`, `is_demo boolean default false`.
- `property_photos`: `tenant_id`, `property_id`, `path`, `alt`, `width`, `height`, `position`. Part 3 Task 2 extends this table.
- `stay_index`: `property_id` primary key, `max_guests`, `from_paise`, `refreshed_at`. The app role has no direct access to it.
- Definer functions: `refresh_stay_index(today date)`, `public_stays(place text, guests int, kind text)`, `public_stay(slug text)`. The last two join `properties` and return only `published` rows, so suspending a property hides it without waiting for a refresh.
- `from_paise` is the lowest nightly price of any active listing over 60 nights, using date price, then weekend, then base.

**Seed:** 12 fictional owners and 24 fictional properties: 8 hotels, 8 resorts and 8 homestays, two in each of Wayanad, Munnar, Fort Kochi, Varkala, Alappuzha, Coorg, Puducherry, Goa, Udaipur, Jaipur, Rishikesh and Manali. Each has rooms, listings, weekday and weekend prices, amenities, a description and photos. Homestays include a whole-home listing that shares its rooms.

- [ ] Failing tests first:
  - Seeding twice leaves the same row counts and IDs.
  - The seed refuses to run when `NODE_ENV=production` or the database host is not local.
  - All eight homestays have an `all` listing linked to every unit.
  - A date price lower than the base becomes the "From" price; one 61 nights away does not.
  - Draft, in-review and suspended properties are never returned, including one suspended after the last refresh.
  - The app role cannot read `stay_index` directly.
- [ ] Implement, run, commit `feat: add stay listings and demo data`.

### Task 3: API and worker

Produces in `@easybook/contracts`:

```ts
type PropertyKind = 'hotel' | 'resort' | 'homestay'
interface StayCard { slug: string; name: string; kind: PropertyKind; city: string; state: string
  maxGuests: number; photos: { path: string; alt: string; width: number; height: number }[]; isDemo: boolean }
interface StayDetail extends StayCard { description: string; amenities: string[]
  rooms: { listingId: string; name: string; description: string; maxAdults: number; maxChildren: number }[] }
interface StayPrice { slug: string; fromPaise: number }
```

| Endpoint | Returns |
|---|---|
| `GET /api/health` | `{ ok, database, redis }` |
| `GET /api/public/stays?where&guests&kind` | `StayCard[]`, at most 60, without prices |
| `GET /api/public/stays/prices?where&guests&kind` | `StayPrice[]`, `no-store` |
| `GET /api/public/stays/:slug` | `StayDetail` |
| `GET /api/public/stays/:slug/prices` | `{ listingId, fromPaise }[]`, `no-store` |

- [ ] Failing tests first:
  - `where=way` finds Wayanad; case and outer spaces do not matter; `%` and `_` are treated as plain text.
  - `guests=5` hides places whose largest listing holds fewer.
  - `guests=0`, `guests=abc` and `kind=castle` return 422 `VALIDATION_FAILED`.
  - An unknown or unpublished slug returns 404 `NOT_FOUND`.
  - No listing response has a key ending in `Paise`, a tenant ID or an owner name.
  - With Redis stopped, listings still return and health reports `redis: false`.
  - `stays.refresh` updates prices and clears cached results; running it twice at once is safe; restarting the worker leaves one daily schedule, not two.
- [ ] Implement, run, commit `feat: add stays API and refresh worker`.

### Task 4: Listing page

- [ ] First check that `next build` works with the repo's TypeScript 7.1. If Next cannot use it, turn off type checking inside `next build` and rely on `pnpm typecheck`, which CI already runs.
- [ ] Failing browser tests at 375 px and 1280 px:
  - 24 cards show; choosing Homestays shows 8 and changes the URL; Back restores 24.
  - Searching "Munnar" shows 2. A search with no result offers "Clear search".
  - The page's HTML has no `₹`; prices then appear without moving the layout.
  - Search, filters, cards and the gallery work with the keyboard and show focus.
  - One `h1`, alt text on every photo, no sideways scrolling, no serious axe problem.
  - With reduced motion, nothing animates.
  - If the API is down, the page shows a plain message and a retry button.
- [ ] Implement with the `frontend-design` skill. Server components by default; only search, photo swiping and prices use client code. The first row of photos loads at once and the rest when needed.
- [ ] Run, commit `feat: add stays landing page`.

### Task 5: Property page

- [ ] Failing browser tests: a card opens `/stays/{slug}`; gallery opens and closes by keyboard; each room shows "From ₹… + taxes"; an unknown slug shows the 404 page; Back returns to the same search and scroll position; demo pages carry `noindex`.
- [ ] Implement, run, commit `feat: add property page`.

### Task 6: One command and final check

- [ ] `pnpm dev` starts Postgres, API (4000), worker and web (3000). `pnpm seed` fills the demo data. `.env.example` lists every variable without secrets.
- [ ] From an empty `.data`, run both commands and open the page in the browser at phone and desktop width.
- [ ] Run tests, typecheck, lint and build. Check the 170 kB limit.
- [ ] Update the roadmap: this part, the `/for-hotels` move, and Part 3's migration number.
- [ ] Commit `chore: add one-command local setup`.

## Photos

40 JPEG photos from unsplash.com, about 15 MB in total: 24 outside views, one per property, and 16 interiors shared between them. The Unsplash licence allows free commercial use. Photographers are credited in `CREDITS.md`. Photos with recognisable people, hotel names or logos are not used.

## Not included

Booking, payments, dates, map, login, saved stays, reviews, owner landing page, deployment, and any Supabase project.

## Finished when

- `pnpm dev` and `pnpm seed` on a clean copy show 24 stays at `http://localhost:3000`.
- Search, filters and property pages work on phone and desktop with data from the API.
- Every test, type check, lint and build passes.
