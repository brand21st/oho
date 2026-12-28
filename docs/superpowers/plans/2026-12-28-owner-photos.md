# Owner Photo Screen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Owners and managers add photos from a phone or computer, sort them into spaces and choose the main ones, and guests see the result at once.

**Architecture:** The API gives the browser a short-lived upload link, and a worker job turns each upload into one clean public image. Order and grouping live in Postgres, read by one SQL function that every guest page uses. The screen is one page in `apps/console`, using its login, `api` helper and shell.

**Tech Stack:** NestJS 12, BullMQ 6, Drizzle, Postgres, sharp 0.35.6, Supabase Storage, Next.js 16.5.3, TanStack Query 5, shadcn/ui

**Spec:** `docs/superpowers/specs/2026-12-28-owner-photos-design.md` and `2026-12-27-photo-tour-design.md`

## Before starting

- `photo-tour` must be merged. Tasks 1 to 3 can start then. Tasks 4 and 5 need Tasks 5, 6 and 8 of `2026-12-27-dashboards-step-1-start.md` merged.
- Work in a new worktree on branch `owner-photos`.
- Before website or console code, read the guide in `node_modules/next/dist/docs/` that `apps/web/AGENTS.md` points to.

## Global Constraints

- The Global Constraints of `2026-12-27-dashboards-step-1-start.md` apply, including row-level security, exact versions, 44px targets, 360px width and WCAG AA.
- Every route needs `property.edit`. Another business's or property's ids answer `NOT_FOUND`.
- Types: `image/jpeg`, `image/png`, `image/webp`. At most 15 MB (15,000,000 bytes), 50 megapixels, 100 photos and 30 spaces a property, 5 main photos.
- Space name 1 to 60 characters, details up to 200, description up to 200.
- Upload links last 10 minutes. The longest side of the public image is 2400 px, never enlarged.
- Guests only ever see photos with status `ready`.
- Migrations take the next free number, after looking in every worktree. Existing ones are never edited.

## Review Focus

1. **Connection drops halfway through 20 photos:** finished ones stay, the others show Try again, and trying again makes no copy (Task 4).
2. **The page is closed before an upload finishes:** no broken tile stays behind; the leftover is cleared within a day (Task 2).
3. **A phone photo with GPS, taken sideways:** upright, with no location (Task 2).
4. **Two people arrange photos at once:** the second gets 409 and the newest list, and no photo disappears (Task 3).
5. **A photo is deleted while the worker prepares it:** it does not come back, and no file is left in storage (Task 2).

## File Structure

```
packages/db/migrations/NNNN_owner_photos.sql
packages/contracts/src/photos.ts          limits, ready names, schemas and answers
apps/api/src/photos/
  photos.controller.ts  photos.service.ts    routes and rules
  photo-image.ts                             bytes in, clean image out
  photo.processor.ts    photos.queue.ts      jobs
  object-store.ts                            interface and Supabase version
  local-store.ts        local-store.controller.ts    local folder, refused in production
apps/console/app/app/[propertyId]/photos/page.tsx
apps/console/components/photos/  photos-screen  main-photos  space-section  photo-tile
                                 photo-form  space-form  use-uploads
apps/console/lib/arrange.ts                  pure list moves
```

---

### Task 1: Order, status and main photos in the database

**Files:**
- Create: `packages/db/migrations/NNNN_owner_photos.sql`
- Modify: `packages/db/src/schema.ts`, `packages/db/src/demo/seed.ts`
- Test: `packages/db/test/photos.test.ts`, `packages/db/test/stays.test.ts`

**Interfaces:**
- Consumes: `photo_spaces`, `property_photos.space_id`, `stay_photos(uuid)`, `public_stay_spaces(text)` from `0008_photo_spaces.sql`
- Produces, on `property_photos`: `status` (`uploading`, `processing`, `ready`, `failed`; default `ready`), `main_position` (0 to 4 or null, unique in a property), `upload_key` (text or null), `failure` (`unreadable`, `too_large` or null). `path`, `width` and `height` become nullable, but a check requires them when `ready`.
- Both `unique (property_id, position)` constraints and the new one become `deferrable initially immediate`, so one transaction can reorder rows.
- `ordered_photos(p_property_id uuid)` returns `(id, space_id, path, alt, width, height, place int)`: ready photos only, `place` from 0. It is the only place that decides order. `stay_photos` and `public_stay_spaces` are rewritten to read it, with unchanged signatures.

Order: main photos by `main_position`; then the others by their rank within their space, then by the space's position. Photos in no space count as one last space.

- [ ] **Step 1: Write the failing tests.**
  - `main photos come first, then one of each space in turn`: spaces A (a1, a2) and B (b1), unsorted u1, main photo a2. Expected paths: `a2, a1, b1, u1`. With no main photo: `a1, b1, u1, a2`.
  - `photos not ready are invisible`: with b1 `processing`, `stay_photos` leaves it out, and every number in `public_stay_spaces().photos` still points at the right path in `stay_photos`.
  - `a blank description is filled in`: `alt` is `Garden at The Blue House`, or `The Blue House` with no space.
  - `two rows can swap places in one transaction` after `set constraints all deferred`.
  - `a ready photo needs its size`: rejected with code `23514`.
  - Existing tests: the demo cover is still first, and each demo stay keeps its present first five photos.
- [ ] **Step 2: Run** `pnpm --filter @easybook/db test`. Expected: FAIL, `status` does not exist.
- [ ] **Step 3: Implement.** The seed gives the first five demo photos `main_position` 0 to 4.
- [ ] **Step 4: Run** `pnpm --filter @easybook/db test`, then `pnpm --filter @easybook/api test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: keep photo order, status and main photos`.

### Task 2: Storage and the clean-up of each photo

**Files:**
- Create: `apps/api/src/photos/{object-store,local-store,local-store.controller,photo-image,photos.queue,photo.processor}.ts`, `apps/api/test/fixtures/photos/{sideways-gps.jpg,small.png,not-a-photo.jpg}`
- Modify: `apps/api/src/{app,core.module,worker-app}.ts`, `apps/api/src/common/{config,tokens}.ts`, `apps/web/proxy.ts`, `.env.example`, `scripts/dev.ts`, `apps/api/package.json` (sharp 0.35.6), `pnpm-lock.yaml`
- Test: `apps/api/test/photo-image.test.ts`, `apps/api/test/photo-processor.test.ts`, `apps/api/test/config.test.ts`

**Interfaces:**
- Produces:

```ts
interface ObjectStore {
  signUpload(key: string, contentType: string): Promise<{ url: string; headers: Record<string, string> }>
  read(key: string, maxBytes: number): Promise<Buffer | null>   // null when missing; throws PhotoProblem('too_large')
  publish(key: string, body: Buffer, contentType: string): Promise<void>   // cached for a year
  remove(keys: string[]): Promise<void>                          // missing keys are fine
}
const OBJECT_STORE: unique symbol
class PhotoProblem extends Error { reason: 'unreadable' | 'too_large' }
cleanPhoto(input: Buffer): Promise<{ body: Buffer; width: number; height: number }>   // WebP, quality 86
PHOTOS_QUEUE = 'photos'; enqueuePhoto(queue: Queue, photoId: string, tenantId: string): Promise<unknown>
enqueueRemoval(queue: Queue, keys: string[]): Promise<unknown>
```

- Upload key: `uploads/{tenantId}/{photoId}`, private. Public key: `photos/{propertyId}/{sha256 of the body, 32 characters}.webp`. `path` is saved as `/media/` plus the public key.
- New settings: `PHOTO_STORE` (`local` or `supabase`), `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, and `MEDIA_URL` for the website. Production refuses `local`. The service key is never logged or sent to a browser.

- [ ] **Step 1: Prove the public address first.** Add `/media/:path*` to `apps/web/proxy.ts`, rewriting to `MEDIA_URL` (locally the API). With `next build && next start`, request `/_next/image?url=%2Fmedia%2F...&w=640&q=75` for a file in the local store. Expected: 200 and an image. If Next's optimiser cannot fetch through the proxy, use a route handler at `apps/web/app/media/[...key]/route.ts` that streams from `MEDIA_URL`, and note it here.
- [ ] **Step 2: Write the failing tests.**
  - `cleanPhoto`: `sideways-gps.jpg` (4000 by 3000, orientation 6) comes out 1800 by 2400 with no `exif`, `xmp` or `iptc` in sharp's metadata. `small.png` (900 by 600) stays 900 by 600. `not-a-photo.jpg` (text) rejects with `unreadable`. A generated 8000 by 7000 image rejects with `too_large`.
  - Processor: a `processing` photo becomes `ready` with path and size, the upload is removed, and the search cache is cleared. Running the job twice gives the same row and one public file.
  - An unreadable file becomes `failed` with `failure = 'unreadable'` and its upload is removed. A storage outage is retried 5 times and only then `failed`.
  - A photo deleted while its image is being made stays deleted, and its public file is removed.
  - The daily job removes `uploading` rows older than 24 hours with their files, and leaves one from 23 hours ago.
  - Local store: an expired or altered upload link gets 403; keys containing `..` get 404; a body over 15 MB gets 413.
  - Config: production with `PHOTO_STORE=local`, or `supabase` without its key, throws and names the setting.
- [ ] **Step 3: Run** `pnpm --filter @easybook/api test photo config`. Expected: FAIL.
- [ ] **Step 4: Implement.** Pass `limitInputPixels: 50_000_000` to sharp and allow two jobs at once, to protect server memory. The local store keeps files in `.data/photos` and signs links with HMAC over key, type and expiry.
- [ ] **Step 5: Run** the same command. Expected: PASS.
- [ ] **Step 6: Commit** `feat: store photos and clean them in the worker`.

### Task 3: Photo routes

**Files:**
- Create: `packages/contracts/src/photos.ts` (export `./photos`), `apps/api/src/photos/{photos.controller,photos.service}.ts`
- Modify: `packages/contracts/package.json`, `packages/contracts/src/errors.ts`, `apps/api/src/app.ts`, `apps/api/src/events/record.ts` (entity types `photo`, `photo_space`)
- Test: `apps/api/test/photos.test.ts`

**Interfaces:**
- Consumes: `ObjectStore`, `enqueuePhoto`, `enqueueRemoval`, `recordChange`, `RequirePermission`, `lockProperty`
- Produces:

```ts
interface OwnerPhoto { id: string; spaceId: string | null; status: PhotoStatus; failure: PhotoFailure | null
  path: string | null; width: number | null; height: number | null; description: string }
interface OwnerSpace { id: string; name: string; details: string }
interface PhotoBoard { spaces: OwnerSpace[]; photos: OwnerPhoto[]; main: string[]; version: string }
interface Arrangement { version: string; main: string[]; spaces: { id: string; photos: string[] }[]; unsorted: string[] }
interface UploadTicket { photoId: string; url: string; headers: Record<string, string> }
const SPACE_IDEAS: readonly string[]
```

| Route | Body | Answer |
|---|---|---|
| `GET /api/properties/:id/photos` | | `PhotoBoard`, photos in arranged order |
| `POST /api/properties/:id/photos` | `{ id, spaceId, contentType, bytes }` | `UploadTicket` |
| `POST /api/photos/:id/finish` | | `OwnerPhoto` |
| `PATCH /api/photos/:id` | `{ description }` | `OwnerPhoto` |
| `DELETE /api/photos/:id` | | 204 |
| `POST /api/properties/:id/photo-spaces` | `{ name, details }` | `OwnerSpace` |
| `PATCH`, `DELETE /api/photo-spaces/:id` | `{ name?, details? }` | `OwnerSpace`, 204 |
| `PUT /api/properties/:id/photo-order` | `Arrangement` | `PhotoBoard` |

- The browser makes the photo's `id` (UUID), so sending the first request again returns a fresh ticket for the same row while it is `uploading` or `failed`.
- `version` is a hash of all space ids, photo ids, their order and the main list. Status and text do not change it.
- New error codes: `PHOTOS_CHANGED` 409, `PHOTO_LIMIT` 409, `LAST_PHOTO` 409.
- `SPACE_IDEAS`: Bedroom, Bathroom, Living room, Kitchen, Dining area, Balcony, Veranda, Garden, Pool, Reception, Restaurant, View, Outside, Parking.

- [ ] **Step 1: Write the failing tests.**
  - Whole path: ticket, `PUT` to its URL, finish, worker, then `GET /api/public/stays/:slug` shows the photo in its space.
  - The same `id` twice gives one row. An `id` that belongs to another business answers 404.
  - Finish before the file arrives answers 422 `VALIDATION_FAILED` and the photo stays `uploading`. Finish twice queues one job.
  - `image/heic` answers 422 with "Please upload a JPG, PNG or WebP photo". 15,000,001 bytes answers 422. The 101st photo and the 31st space answer `PHOTO_LIMIT`, also when two are sent together.
  - Order: saves spaces, photos and main list; returns the new `version`. An old `version`, a missing id, a repeated id or another property's id changes nothing (409 for the version, 422 for the ids). A sixth main photo, or a main photo that is not `ready`, answers 422.
  - Deleting a space moves its photos to the end of the unsorted ones. Deleting the last ready photo of a published property answers `LAST_PHOTO`; of a draft it works.
  - Front desk and housekeeping get 403 on every route; a manager limited to another property gets 404. The route list is read from Nest.
  - Every change writes one `audit_log` row and a `property.changed` event, and clears the search cache.
- [ ] **Step 2: Run** `pnpm --filter @easybook/api test photos`. Expected: FAIL, 404 for the new routes.
- [ ] **Step 3: Implement.** Take `lockProperty` before counting or reordering. Clear the cache and queue jobs after the transaction commits.
- [ ] **Step 4: Run** `pnpm --filter @easybook/api test && pnpm typecheck`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: add photo and space routes for owners`.

### Task 4: The Photos screen

**Files:**
- Create: `apps/console/app/app/[propertyId]/photos/page.tsx`, `apps/console/components/photos/**`, `apps/console/lib/arrange.ts`
- Modify: the menu list in `apps/console/components/shell/`, `apps/console/messages/en.json`, `apps/console/proxy.ts` (`/media`)
- Test: `apps/console/test/arrange.test.ts`, `apps/console/e2e/photos.spec.ts`

**Interfaces:**
- Consumes: Task 3's routes and types; `api`, `useProperty`, `checkPage`, `newHotel` from dashboards step 1
- Produces:

```ts
type PhotoMove = { photoId: string; to: { spaceId: string | null; index: number } }
toArrangement(board: PhotoBoard): Arrangement
movePhoto(a: Arrangement, move: PhotoMove): Arrangement
moveSpace(a: Arrangement, spaceId: string, by: -1 | 1): Arrangement
setMain(a: Arrangement, photoId: string, index: number | null): Arrangement   // unchanged when 5 are chosen
useUploads(propertyId: string): { items: UploadItem[]; add(files: File[], spaceId: string | null): void; retry(id: string): void; dismiss(id: string): void }
type UploadItem = { id: string; spaceId: string | null; preview: string; progress: number; state: 'waiting' | 'sending' | 'preparing' | 'failed'; problem?: string }
```

- [ ] **Step 1: Write the failing unit tests.** A photo moves within a space, between spaces and to unsorted, and appears exactly once. The first space cannot move up. A sixth main photo changes nothing.
- [ ] **Step 2: Write the failing browser tests**, computer and phone:
  - Add the space "Living room" from the list and "Pool deck" by typing; add three photos to the first; progress shows, then the photos.
  - Move a photo to Pool deck and up one place with its buttons only. Reload keeps it.
  - Choose two main photos. "See it as a guest" opens the stay page with those two first.
  - With uploads blocked after the first of three: one is ready and two say "Not added. Try again". Unblock and retry: three photos, no copies.
  - Leaving while photos are being sent asks first. A HEIC file and a 16 MB file are named with their reason while the others continue.
  - A change made through the API meanwhile: the next move shows "Photos changed on another device" and the newest list.
  - Deleting asks first. The last photo of a published property explains why it must stay.
  - A new property shows "Add your first photos", with no empty boxes. `checkPage` passes with photos, with none and with a dialog open.
- [ ] **Step 3: Run** `pnpm --filter @easybook/console test`. Expected: FAIL, `arrange` not found.
- [ ] **Step 4: Implement.** File input: `accept="image/jpeg,image/png,image/webp" multiple`. Send three at once with `XMLHttpRequest`, for progress. Refetch every 2 seconds only while a photo is being prepared. Drag with pointer events on wide screens only; buttons everywhere. Show a move after the API confirms it.
- [ ] **Step 5: Run** `pnpm --filter @easybook/console test && pnpm build && pnpm --filter @easybook/console e2e photos`. Expected: PASS.
- [ ] **Step 6: Commit** `feat: add the owner photo screen`.

### Task 5: Supabase Storage, whole journey and handover

**Files:**
- Modify: `apps/api/src/photos/object-store.ts`, `apps/console/e2e/journey.spec.ts`, `docs/superpowers/plans/2026-12-26-stage-1-roadmap.md`, `docs/superpowers/plans/2026-12-26-part-3-websites-and-landing.md`
- Create: `docs/photo-storage.md`
- Test: `apps/api/test/supabase-store.test.ts`

**Interfaces:**
- Consumes: `ObjectStore` from Task 2
- Produces: `class SupabaseStore implements ObjectStore`, over Supabase's Storage HTTP API

- [ ] **Step 1: Write the failing tests** against a stubbed server: `uploads/` keys go to a private bucket and `photos/` keys to a public one; the service key is only in the `Authorization` header; a 404 from `read` is null; 500 throws, so the job retries. The same contract tests run on the local store.
- [ ] **Step 2: Run** `pnpm --filter @easybook/api test store`. Expected: FAIL.
- [ ] **Step 3: Implement**, and extend the journey test: a new owner sets up a hotel, adds photos to two spaces, the property is set to published in the test database, and a guest opens the tour and sees both spaces.
- [ ] **Step 4: Write** `docs/photo-storage.md`: the two buckets, their limits (15 MB, three types), the four settings, and how to check them on a test project. In the roadmap, mark this done and Part 3 Task 2 as replaced by it.
- [ ] **Step 5: Run** `pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm e2e`. Expected: PASS. Then look at the screen at 375 px and 1280 px.
- [ ] **Step 6: Commit** `feat: keep photos in Supabase Storage`.

## Finished when

- An owner on a phone turns a set of photos into a tour with spaces and main photos, and a guest sees it straight away.
- Every line of Review Focus has a passing test.
- Not proved until a Supabase project exists: real uploads to Supabase Storage. The first-deployment plan covers it.
