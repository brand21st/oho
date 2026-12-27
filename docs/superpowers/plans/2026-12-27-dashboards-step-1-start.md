# Dashboards Step 1 (Start) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A hotel owner can sign up, set up a hotel, invite their team, manage rooms, prices and settings, and housekeeping can mark rooms clean, all saving real data.

**Architecture:** A new Next.js app, `apps/console`, renders in the browser and calls the existing NestJS API through a same-origin `/api` proxy. The API gains the caller's profile, team invitations, hotel contact details, one-call room creation and a housekeeping view. Sign-in sits behind one `AuthClient` interface with two versions: Supabase, and a development one that production refuses.

**Tech Stack:** Next.js 16.5.3, React 19.3.1, Tailwind 4.3.5, shadcn/ui, TanStack Query 5, react-hook-form 7, Supabase JS 2, NestJS 12, Drizzle, Postgres, Vitest, Playwright

**Spec:** `docs/superpowers/specs/2026-12-27-dashboards-design.md`, sections 4, 5, 6 (Housekeeping, Rooms & prices, Hotel settings), 9 to 11. Approved look: `docs/superpowers/mockups/dashboards/hotel.html`.

## Before starting

- Work in a new worktree on branch `dashboards-1-start`, made from `part-1-booking-core`. It must contain `fa8912c`.
- Do not edit `apps/api/src/bookings/**`, `apps/api/src/availability/**` or `packages/contracts/src/schemas.ts` beyond the lines named in Task 3. Another session is changing them.
- Before `apps/console` code, read the guides in `node_modules/next/dist/docs/` that `apps/web/AGENTS.md` points to. This Next.js version differs from older ones.

## Global Constraints

- Every rule stays in the API. The console never talks to the database, and hides actions a role cannot use only as a courtesy.
- One hotel must never see another's data. Anything outside the caller's business or properties answers `NOT_FOUND`.
- Exact dependency versions, no ranges, as in `apps/web/package.json`. Same versions as `apps/web` where both use a package. Others: `@supabase/supabase-js` 2.121.0, `@tanstack/react-query` 5.108.11, `react-hook-form` 7.94.0, `@hookform/resolvers` 7.0.34, `radix-ui` 1.10.1, `class-variance-authority` 0.7.1, `clsx` 2.1.1, `tailwind-merge` 3.7.3, `sonner` 2.0.8, `tw-animate-css` 1.5.0.
- Colours: ink `#12372a`, ink-deep `#0b271d`, paper `#fbfaf5`, white, marigold `#e8a317`, leaf `#4b6358`, mist `#e3e8e1`, alert `#9b2c1b`. Headings Bricolage Grotesque, text Instrument Sans. Light mode only.
- Yellow means "needs an answer". Red only for money owed, failures and taking something away. Colour is never the only sign.
- Works from 360px wide with no sideways scrolling. Touch targets at least 44px. WCAG AA. Everything works by keyboard.
- Interface text lives in `apps/console/messages/en.json`, in plain words. Money is paise in the API and `₹2,500` on screen. Dates are India dates.
- Nothing shows as saved until the API confirms it. A failed save keeps what was typed and says what to do. Buttons show they are working and cannot be pressed twice.
- A menu item appears only when its screen works. No collect buttons, paid amounts or cash totals.
- New tables with `tenant_id` get forced row-level security, the `tenant_isolation` policy and grants to `easybook_app`, as in `0002_security.sql`. Definer functions set `search_path = pg_catalog, public, pg_temp` and are revoked from `public`.
- Migrations take the next free number when written. Look in every worktree (`git worktree list`): `0008` and `0009` are already taken in other worktrees. Existing migration files are never edited.
- Names, phones and emails never go into `audit_log`, `outbox` or server logs.

## Review Focus

1. **Owner closes setup halfway and continues on another device:** it opens at the right step, with nothing made twice (Task 6).
2. **"Create rooms" pressed twice, or sent again after a lost answer:** one set of rooms; the second try says the names exist (Task 3).
3. **Invited as `Asha@Example.com`, signs up as `asha@example.com`:** the link works (Task 4).
4. **Sign-in runs out while a long form is filled in:** the typed text stays, and saving works after signing in again (Task 9).
5. **Someone is removed, or their role drops, while the app is open:** the next action says plainly that they no longer have access, and does not loop or show a blank page (Task 10).

## Decisions made in this plan

- Name, mobile and email are stored on `members`. A person in two businesses has them copied to both by one function.
- The email in a login is trusted only from the token's top-level `email` claim, never `user_metadata`, which people can edit themselves. Supabase's "Confirm email" must be on; the first-deployment plan has to prove it.
- `GET /api/me` works out the next setup step from saved data. No "setup finished" flag exists to go wrong.
- The property is in the page address (`/app/[propertyId]/...`), so shared links open the right hotel.
- `isAdmin` is not in `/api/me` yet. Step 3 adds it with the admin tables.
- Live updates arrive in step 2. Until then Housekeeping refetches every 15 seconds while visible, and when the page is opened again.
- Rooms & prices warns about room types without a price. Setup does not reopen for them.

## File Structure

```
packages/contracts/src/     phone.ts  console.ts (request and answer shapes for this plan)
packages/db/migrations/     NNNN_console_start.sql
apps/api/src/identity/      me.controller.ts  me.service.ts  dev-sign-in.ts  dev-sign-in.controller.ts
apps/api/src/team/          team.controller.ts  invitations.controller.ts  team.service.ts
apps/api/src/properties/    rooms.controller.ts  rooms.service.ts (room creation, housekeeping, date prices)
apps/console/
  app/                      layout, page (sends people to the right place), sign-in, sign-up,
                            forgot-password, reset-password, join/[token], setup
  app/app/[propertyId]/     layout (shell), page, housekeeping, rooms, settings, team
  components/ui/            shadcn components
  components/shell/         sidebar, bottom bar, property switch, account menu
  components/<screen>/      one folder per screen
  lib/                      api.ts  auth/  me.ts  session.tsx  text.ts  room-names.ts
  messages/en.json   e2e/   test/   proxy.ts
```

---

### Task 1: Who am I, contact details and the database

**Files:**
- Create: `packages/db/migrations/NNNN_console_start.sql`, `packages/contracts/src/{phone,console}.ts`, `apps/api/src/identity/{me.controller,me.service}.ts`
- Modify: `packages/db/src/schema.ts`, `packages/contracts/{package.json,src/errors.ts}`, `apps/api/src/identity/auth.guard.ts`, `apps/api/src/app.ts`, `packages/db/test/security.test.ts`
- Test: `packages/contracts/test/phone.test.ts`, `apps/api/test/me.test.ts`

**Interfaces:**
- Produces, in `@easybook/contracts/console` (new export, same shape as `./schemas`):

```ts
phoneSchema: ZodType<string>            // in phone.ts; '98765 43210' becomes '+919876543210'
updateMeSchema                          // strict { name: 1..120, phone?: phoneSchema }
type SetupStep = 'contact' | 'property' | 'property_contact' | 'rooms' | 'prices'
interface Business { id: string; name: string; role: Role; nextStep: SetupStep | null
  properties: { id: string; name: string; kind: PropertyKind }[] }
interface Me { email: string | null; name: string | null; phone: string | null; businesses: Business[] }
```

- Produces, in the API: `CurrentEmail` parameter decorator (`string | null`, trimmed and lowercased); `GET /api/me` and `PATCH /api/me`, both `@SignedIn()`, both answering `Me`.
- Error codes: `INVITATION_GONE` 410, `INVITATION_EMAIL` 403, `ALREADY_MEMBER` 409.
- Database: `members` + `name`, `email`, `phone_e164`; `properties` + `address`, `pin_code` (six digits, not starting with 0), `phone_e164`; all nullable. Table `invitations`: `id`, `tenant_id`, `name`, `email` (lowercase), `role` (not owner), `all_properties`, `property_ids uuid[]`, `token_hash` unique, `expires_at`, `created_by`, `accepted_at`, `cancelled_at`, `created_at`. One open invitation per business and email.
- Definer functions: `my_businesses(p_user_id uuid)` returning tenant id, tenant name, role, member id, `all_properties`, name, email, phone; `save_contact(p_user_id uuid, p_name text, p_phone text, p_email text)`, where a null phone or email keeps the old one; `resolve_invitation(p_token_hash text)` returning tenant id and invitation id.

- [ ] **Step 1: Write the failing tests.**

```ts
expect(phoneSchema.parse('098765-43210')).toBe('+919876543210')
expect(phoneSchema.parse('+44 20 7946 0958')).toBe('+442079460958')
expect(phoneSchema.safeParse('12345').success).toBe(false)
```

  - `/api/me` for a new person: `businesses: []`, email from the token.
  - `nextStep` through the whole path: new business without owner phone `contact`; then `property`; a property without address, PIN code or phone `property_contact`; without an active room type `rooms`; with no priced room type `prices`; then `null`. A second room type without a price keeps `null`. Managers, front desk and housekeeping always get `null`.
  - A property created before this plan, with rooms and prices, gives `property_contact`, then `null`.
  - A manager limited to one of two properties sees only that one in `properties`.
  - Someone in two businesses gets both, and `PATCH` changes their name in both. The colleague in the same business is unchanged.
  - An owner's `PATCH` without a phone works only if one is already saved; otherwise 422 on `phone`.
  - A token whose `user_metadata.email` differs from `email` uses `email`. Without `email`, `Me.email` is null.
  - Security tests: add `invitations` to `fillTenant`, so the existing isolation checks cover it.
- [ ] **Step 2: Run** `pnpm --filter @easybook/contracts --filter @easybook/db --filter @easybook/api test`. Expected: FAIL.
- [ ] **Step 3: Implement.** `readToken` in the guard also returns the email. `TenantsController` stays as it is; setup calls it and then `PATCH /api/me`.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add profile, contact details and invitation tables`.

### Task 2: Development sign-in

**Files:**
- Create: `apps/api/src/identity/{dev-sign-in,dev-sign-in.controller}.ts`
- Modify: `apps/api/src/{app,main}.ts`, `apps/api/src/common/config.ts`, `apps/api/test/{helpers,e2e-server}.ts`, `scripts/dev.ts`, `.env.example`
- Test: `apps/api/test/dev-sign-in.test.ts`, `apps/api/test/config.test.ts`

**Interfaces:**
- Produces:

```ts
interface ApiConfig { /* existing */ devSignIn: boolean }          // DEV_SIGN_IN=1
class DevSignIn { static create(keyFile?: string): Promise<DevSignIn>   // no file: a key in memory only
  keySet: JWTVerifyGetKey
  sign(email: string, now: Date): Promise<{ accessToken: string; expiresAt: string }> }   // 12 hours
```

- `POST /api/dev/sign-in` with `{ email }` answers `{ accessToken, expiresAt }`. The same email, in any case, always gives the same user ID.
- `startTestApp({ devSignIn: true })`. The e2e server turns it on and reads its port from `E2E_PORT`, default 4100.

- [ ] **Step 1: Write the failing tests.**
  - `readConfig({ NODE_ENV: 'production', DEV_SIGN_IN: '1', ...all required })` throws `DEV_SIGN_IN is not allowed in production`.
  - `readConfig({ DEV_SIGN_IN: '1', HOST: '0.0.0.0' })` throws too: it runs only on `127.0.0.1`.
  - Off by default: `POST /api/dev/sign-in` answers 404.
  - On: the token opens `/api/me` with that email. `A@x.in` and `a@x.in` are one person. A token from another key is refused.
  - With a key file, a second `create` accepts tokens signed by the first.
- [ ] **Step 2: Run** `pnpm --filter @easybook/api test`. Expected: FAIL.
- [ ] **Step 3: Implement.** An ES256 key; its issuer is `http://development.easybook.invalid`. The controller is registered only when `devSignIn` is true. `pnpm dev` sets `DEV_SIGN_IN=1` and keeps the key in `.data/dev-sign-in-key.json`; confirm that `.data` is ignored by git.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add development sign-in`.

### Task 3: Rooms, housekeeping, hotel contact and the GST lock

**Files:**
- Create: `apps/api/src/properties/{rooms.controller,rooms.service}.ts`
- Modify: `apps/api/src/properties/properties.service.ts`, `apps/api/src/app.ts`, `packages/contracts/src/console.ts`, `packages/contracts/src/schemas.ts` (three lines in `propertyFields`)
- Test: `apps/api/test/rooms.test.ts`, `apps/api/test/properties.test.ts`

**Interfaces:**
- The booking session has its own uncommitted `phone` rule in `schemas.ts` with the same behaviour. If it is merged by now, make `phone.ts` its only home and import it there.
- `propertyFields` gains `address: text(300)`, `pinCode` (`/^[1-9]\d{5}$/`) and `phoneE164: phoneSchema`.
- Produces:

```ts
createRoomsSchema   // strict { roomTypes: 1..20 of { name: 1..120, roomNames: 1..100 names of 1..60 }, wholeHome?: 1..120 }
                    // no room name twice; `wholeHome` names a room type that books every room together
interface HousekeepingRoom { id: string; name: string; status: 'clean' | 'dirty' | 'repair'; roomTypes: string[] }
```

| Endpoint | Permission | Answer |
|---|---|---|
| `POST /api/properties/:id/room-types` | `property.edit` | `{ listings }`, each as `POST listings` answers it; all or nothing |
| `GET /api/properties/:id/housekeeping` | `unit.status` | `{ rooms: HousekeepingRoom[] }`, active rooms only |
| `GET /api/listings/:id/rate-overrides?from&to` | `rates.edit` | `{ night, amountPaise }[]`; `to` not included, at most 92 days |

- `GET /api/properties/:id` also answers `gstRatesReady: boolean`. For a role without `calendar.view`, listings have no `rates` key.

- [ ] **Step 1: Write the failing tests.**
  - Creating "Deluxe Room" with `['101', '102', '103']` makes three rooms and one room type holding them. Two room types in one call make both. With `wholeHome: 'Whole home'` there is also one with `allocationMode: 'all'` over every room made.
  - The same request twice at once: one 201, one 422 on `roomTypes`, three rooms in total. If one name exists already, nothing is made.
  - The room type and its rooms appear in the audit log. One `property.changed` event is written.
  - Rooms sort as people count: `2, 10, 101, A1, A2, A10`.
  - Housekeeping sees no rates in the property detail, no price anywhere in the housekeeping answer, and gets 403 on `rate-overrides`. Front desk still sees rates.
  - Date prices: only the asked range, and 404 for a property the manager may not open.
  - `gstRegistered: true` on create and update answers 422 `TAX_NOT_CONFIGURED` with no tax rate, and with one that starts tomorrow. With one starting today it saves. Turning it off always works, and a property already registered can still save other settings.
  - The phone is stored as `+91…`, and a PIN code of five digits is refused.
- [ ] **Step 2: Run** `pnpm --filter @easybook/api test`. Expected: FAIL.
- [ ] **Step 3: Implement.** "Today" for the GST check comes from `indiaToday(clock.now())`. Sort with `Intl.Collator('en', { numeric: true })` in the property detail as well.
- [ ] **Step 4: Run the same command.** Expected: PASS, including every older property test.
- [ ] **Step 5: Commit** `feat: add room creation, housekeeping view and hotel contact`.

### Task 4: Team and invitations

**Files:**
- Create: `apps/api/src/team/{team.controller,invitations.controller,team.service}.ts`
- Modify: `apps/api/src/app.ts`, `packages/contracts/src/console.ts`
- Test: `apps/api/test/team.test.ts`

**Interfaces:**
- Produces:

```ts
type StaffRole = 'manager' | 'front_desk' | 'housekeeping'
accessSchema  // strict { role: StaffRole, allProperties: boolean, propertyIds: id[] }; exactly one of all or a list
inviteSchema  // accessSchema + { name: 1..120, email }
interface TeamMember { id: string; name: string | null; email: string | null; role: Role; allProperties: boolean; propertyIds: string[]; isYou: boolean }
interface TeamInvitation { id: string; name: string; email: string; role: StaffRole; allProperties: boolean; propertyIds: string[]; expiresAt: string; expired: boolean }
interface InvitationPreview { businessName: string; role: StaffRole; emailHint: string }   // 'a•••@example.com'
```

| Endpoint | Who | Answer |
|---|---|---|
| `GET /api/team` | `team.manage` | `{ members, invitations }`, open or expired invitations only |
| `POST /api/team/invitations` | `team.manage` | `{ invitation, token }` |
| `POST /api/team/invitations/:id/renew` | `team.manage` | `{ invitation, token }`; the old link stops |
| `DELETE /api/team/invitations/:id` | `team.manage` | `{ cancelled: true }` |
| `PATCH /api/team/members/:id` with `accessSchema` | `team.manage` | `TeamMember` |
| `DELETE /api/team/members/:id` | `team.manage` | `{ removed: true }` |
| `GET /api/public/invitations/:token` | anyone with the link | `InvitationPreview` |
| `POST /api/invitations/accept` with `{ token }` | `@SignedIn()` | `{ businessId, propertyId: string or null }` |

- [ ] **Step 1: Write the failing tests.**
  - Full path: invite, preview, accept with the right email, and the new front desk person can open only the chosen property.
  - Accepting twice, and five times at once: one membership; the later answers are 410 `INVITATION_GONE`. Also 410 for expired (7 days and 1 second), cancelled, renewed and unknown tokens.
  - Another email gets 403 `INVITATION_EMAIL`, and the invitation stays usable. `Asha@Example.com` and `asha@example.com` match. A token without an email gets 403.
  - Inviting a present member's email, or accepting while already a member: 409 `ALREADY_MEMBER`. Inviting an email with an open invitation renews it.
  - Role `owner` is refused in both invite and change. A property of another business is 422. The owner's own membership cannot be changed or removed (403).
  - After removal, the person's next request is refused with 403. After a role change to housekeeping, their next price change is 403.
  - Managers, front desk and housekeeping get 403 on every `/api/team` route.
  - Another business's member or invitation ID gives 404.
  - The database holds no token, only its hash. Audit rows hold role and property IDs, and no name or email.
- [ ] **Step 2: Run** `pnpm --filter @easybook/api test`. Expected: FAIL.
- [ ] **Step 3: Implement.** Tokens are 32 random bytes in base64url, stored as SHA-256. Accepting locks the invitation row, adds the member with the invitation's name and email, and marks it accepted, in one transaction. Team audit rows go straight to `audit_log`; `outbox` needs a property and is not used here.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add team invitations`.

### Task 5: The console app: sign-in and shell

**Files:**
- Create: `apps/console/**` (config, layout, theme, `components/ui`, `components/shell`, `lib/**`, `proxy.ts`, sign-in pages, `app/app/[propertyId]/{layout,page}.tsx`)
- Modify: `scripts/dev.ts` (`CONSOLE_PORT`, default 3001), `turbo.json`, `.env.example`, `pnpm-lock.yaml`
- Test: `apps/console/test/{auth,api}.test.ts`, `apps/console/e2e/{sign-in.spec,helpers}.ts`

**Interfaces:**
- Consumes: `Me`, `can`, `POST /api/dev/sign-in`
- Produces:

```ts
interface Session { accessToken: string; email: string }
type AuthProblem = 'wrong_details' | 'not_confirmed' | 'weak_password' | 'link_expired' | 'too_many' | 'offline' | 'unknown'
class AuthError extends Error { problem: AuthProblem }
interface AuthClient {
  kind: 'supabase' | 'development'
  session(): Promise<Session | null>                       // refreshed when needed
  onChange(listener: (session: Session | null) => void): () => void   // also from other tabs
  signIn(email: string, password: string): Promise<void>
  signUp(email: string, password: string, returnTo: string): Promise<'signed_in' | 'confirm_email'>
  sendReset(email: string): Promise<void>
  setPassword(password: string): Promise<void>
  signOut(): Promise<void>                                 // this device only
}
class ApiError extends Error { status: number; code: ErrorCode | 'OFFLINE'; details?: unknown }
api<T>(path: string, options?: { method?: string; body?: unknown; businessId?: string }): Promise<T>
useMe(): Me; useProperty(): { property: { id: string; name: string; kind: PropertyKind }; business: Business; can(p: Permission): boolean }
checkPage(page: Page): Promise<void>        // e2e helper: accessibility rules and no sideways scrolling
newOwner(page: Page): Promise<{ email: string }>   // e2e helper: signs up with a fresh email
```

- [ ] **Step 1: Write the failing tests.**
  - `api`: sends the token and `X-Tenant-Id`; turns the error body into `ApiError`; a network failure is `OFFLINE`; a 401 asks `AuthClient` for a fresh session and tries once more, never twice.
  - Supabase version with a stubbed client: each Supabase error maps to its `AuthProblem`. `sendReset` answers the same for unknown emails. `returnTo` accepts only paths inside this app (`/join/x` yes; `https://evil.test`, `//evil.test` and `/\evil.test` become `/`).
  - Browser, computer and phone: sign up leads to setup; sign out returns to sign-in and Back shows no hotel data; reload keeps the session; an address opened while signed out returns there after sign-in; a wrong property ID shows "This page is not available" with a way home.
  - The menu shows Housekeeping only to front desk and housekeeping; managers also get Rooms & prices and Hotel settings; owners also get Team. A menu entry is added in the task that builds its screen, so here the test covers the list as data.
  - Password reset with the stubbed client: asking always answers "If this email has an account, a link is on its way." A used or old link says so and offers a new one. Setting a new password signs the person in.
  - `checkPage` passes on every page of this task.
  - A production build with neither Supabase settings nor `NEXT_PUBLIC_DEV_SIGN_IN=1` fails with a message naming the missing settings.
- [ ] **Step 2: Run** `pnpm --filter @easybook/console test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Add shadcn components with its CLI: button, input, label, select, checkbox, radio-group, dialog, alert-dialog, sheet, dropdown-menu, table, skeleton, sonner. Map its colour variables to the brand colours; delete its dark theme.
  - `proxy.ts`, `lib/fonts.ts` and `lib/text.ts` follow the files of the same name in `apps/web`.
  - Headers on every page: `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex`.
  - Development sign-in uses the same forms, with a strip: "Development sign-in: any password of 8 letters or more works."
  - `/` goes to sign-in, the business choice, setup, or the last property used on this device, in that order of need. `/app/[propertyId]` opens Housekeeping until step 2.
  - Signing out clears the query cache. A person without a business sees "Start your hotel" and "I was invited", which explains to open the link.
  - Playwright: console on 3200, API on 4110 through `E2E_PORT`; both `desktop` and `phone` projects as in `apps/web`.
- [ ] **Step 4: Run** `pnpm --filter @easybook/console test && pnpm build && pnpm --filter @easybook/console e2e`. Expected: PASS. Then `pnpm dev` and open `http://localhost:3001`.
- [ ] **Step 5: Commit** `feat: add the hotel console with sign-in`.

### Task 6: First setup

**Files:**
- Create: `apps/console/app/setup/page.tsx`, `apps/console/components/setup/{contact,property,rooms,prices}-step.tsx`, `apps/console/lib/room-names.ts`
- Test: `apps/console/test/room-names.test.ts`, `apps/console/e2e/setup.spec.ts`

**Interfaces:**
- Consumes: `SetupStep`, `POST /api/tenants`, `PATCH /api/me`, property, room type, listing and rates endpoints
- Produces: `roomNames(first: string, count: number): string[]`; e2e helper `newHotel(page, { rooms }): Promise<{ propertyId: string }>`, which makes one through the API

- [ ] **Step 1: Write the failing tests.**

```ts
expect(roomNames('101', 3)).toEqual(['101', '102', '103'])
expect(roomNames('A9', 2)).toEqual(['A9', 'A10'])
expect(roomNames('007', 2)).toEqual(['007', '008'])
expect(roomNames('Garden', 2)).toEqual(['Garden 1', 'Garden 2'])
expect(roomNames('Garden', 1)).toEqual(['Garden'])
```

  - A hotel with two room types and prices, from sign-up to Housekeeping, on computer and phone. Reload shows the same rooms.
  - A homestay with "Also offer the whole home" ticked gets one room type per room plus "Whole home", which uses every room together, all from one call.
  - Leaving after each step and signing in from a second browser context continues at that step, with no second business, property or room.
  - An existing hotel without an address and phone is asked only for those.
  - "Add a property" in the property switch opens `/setup?property=new` for people who may add one. It goes through property, rooms and prices for that property only, and can be left and continued at `/setup?property=<id>`.
  - A lost answer to "Create rooms" (the request reaches the API, the answer is cut off): pressing again shows that the rooms exist and offers Continue.
  - The hotel phone field says: "Guests will see this number on EasyBook." Prices say they are without GST.
- [ ] **Step 2: Run** `pnpm --filter @easybook/console test`. Expected: FAIL.
- [ ] **Step 3: Implement.** The step shown comes from `nextStep`, refetched after each save. For an added property it comes from that property's own detail, by the same rules. Room names are shown before creating and can be edited. Weekend price is optional; guests included starts at 2, and the most adults defaults to the same number.
- [ ] **Step 4: Run the unit and e2e tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add first setup for hotels`.

### Task 7: Housekeeping

**Files:**
- Create: `apps/console/app/app/[propertyId]/housekeeping/page.tsx`, `apps/console/components/housekeeping/**`
- Test: `apps/console/e2e/housekeeping.spec.ts`

**Interfaces:**
- Consumes: `GET /api/properties/:id/housekeeping`, `PATCH /api/units/:id/housekeeping`

- [ ] **Step 1: Write the failing tests.**
  - Groups in order: To clean, Needs repair, Clean, each with its count. An empty group is left out; all clean says "Every room is clean."
  - Mark clean, Needs cleaning and Needs repair each save, move the room and survive a reload. Focus stays near the moved room, and the change is announced to screen readers.
  - A housekeeping login lands here, sees no price or guest detail, and has no other menu entry. Opening `/rooms` directly shows "Your role does not include this page".
  - A failed save leaves the room where it was and says "Not saved. Try again." Offline shows a bar and turns the buttons off.
  - A room marked clean in one browser shows in another within 15 seconds.
  - Room 2 is listed before room 10.
- [ ] **Step 2: Run** `pnpm --filter @easybook/console e2e housekeeping`. Expected: FAIL.
- [ ] **Step 3: Implement** in the look of the mockup's Housekeeping screen, without arrivals and guests, which join in step 2.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add housekeeping screen`.

### Task 8: Rooms and prices

**Files:**
- Create: `apps/console/app/app/[propertyId]/rooms/page.tsx`, `apps/console/components/rooms/{room-type-card,room-type-form,rates-form,date-prices}.tsx`
- Test: `apps/console/e2e/rooms.spec.ts`, `apps/console/test/date-prices.test.ts`

**Interfaces:**
- Consumes: every unit, listing, rates and `rate-overrides` endpoint
- Produces: `nightlyPaise(rates: Rates, overrides: { night: string; amountPaise: number }[], night: LocalDate): number`

- [ ] **Step 1: Write the failing tests.**
  - `nightlyPaise`: a date price wins over the weekend price, which wins over the normal price. Without a weekend price the normal one applies on weekend days. The result equals `quoteStay` for the same night and included guests.
  - Add a room type with rooms; rename it; add and rename a room; change normal and weekend prices, extra guest prices and minimum nights. Each survives a reload.
  - Set a price for chosen dates and weekdays in a month; those nights are marked, and "Back to normal price" clears them. Past nights cannot be chosen.
  - `₹4,100` and `4100.50` are read as 410000 and 410050 paise. Zero, minus and words show a message at the field.
  - Switching off a room with a coming booking is refused and lists the booking numbers. The test makes that booking in the database.
  - A room type without a price shows a yellow "No price yet. Guests cannot book it."
  - Prices say "without GST" and "applies to new bookings only".
- [ ] **Step 2: Run the two test files.** Expected: FAIL.
- [ ] **Step 3: Implement.** Forms open in a side panel with its own address (`?edit=<id>`), so Back closes it. A panel with unsaved changes asks before closing. On a phone the month is a list by week.
- [ ] **Step 4: Run the two test files.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add rooms and prices screen`.

### Task 9: Hotel settings

**Files:**
- Create: `apps/console/app/app/[propertyId]/settings/page.tsx`, `apps/console/components/settings/**`
- Test: `apps/console/e2e/settings.spec.ts`

**Interfaces:**
- Consumes: `GET` and `PATCH /api/properties/:id`, `gstRatesReady`

- [ ] **Step 1: Write the failing tests.**
  - Name, type, description, address, town, state, PIN code, hotel phone, check-in and check-out times and cancellation rule save and survive a reload. Only changed fields are sent.
  - "GST-registered" is locked, with "EasyBook is setting up GST rates", until a rate is in force. After the test adds one, it can be turned on.
  - Instant or request booking, payment choice and time limits are not on the page.
  - With the session ended in the background, saving keeps every typed word and says "You were signed out", with a link that opens sign-in in a new tab. After signing in there, saving works.
  - Leaving with unsaved changes asks first.
- [ ] **Step 2: Run** `pnpm --filter @easybook/console e2e settings`. Expected: FAIL.
- [ ] **Step 3: Implement.** Put the signed-out message in the shared form component, so Tasks 6, 8 and 10 get it too.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add hotel settings screen`.

### Task 10: Team and joining

**Files:**
- Create: `apps/console/app/app/[propertyId]/team/page.tsx`, `apps/console/app/join/[token]/page.tsx`, `apps/console/components/team/**`
- Test: `apps/console/e2e/team.spec.ts`

**Interfaces:**
- Consumes: every endpoint of Task 4, `AuthClient.signUp` with `returnTo`

- [ ] **Step 1: Write the failing tests.**
  - The owner invites a front desk person for one of two hotels and copies the link. In a second browser context that person opens it, sees the business and role, signs up, joins and lands in that hotel.
  - "Send on WhatsApp" opens `https://wa.me/?text=` with the message and link. EasyBook sends nothing by itself.
  - Signed in as someone else: the page names the email hint and offers to sign out and continue. The link still works afterwards.
  - Used, expired and cancelled links all say "This link no longer works. Ask the owner for a new one."
  - New link, cancel, change role and remove each work; removing asks first and names the person.
  - While the removed person's app is open, their next action shows "You no longer have access to this hotel" with a way to the start page.
  - A manager has no Team entry, and the address shows "Your role does not include this page".
- [ ] **Step 2: Run** `pnpm --filter @easybook/console e2e team`. Expected: FAIL.
- [ ] **Step 3: Implement.** The link is shown once, right after it is made, with "You can make a new link later." A short line under each role says what it can do.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add team screen and joining`.

### Task 11: Whole journey and handover

**Files:**
- Create: `apps/console/e2e/journey.spec.ts`, `apps/api/test/roles.test.ts`
- Modify: `docs/superpowers/plans/2026-12-26-stage-1-roadmap.md`

- [ ] **Step 1: Write the tests.**
  - Journey on computer and phone: sign up, set up, invite housekeeping, who joins and marks a room as needing repair; the owner sees it, changes a price and the hotel's phone; all of it is there after signing in again. `checkPage` runs on every screen, with panels open.
  - Every console API route by role: the test reads the route list from Nest and calls each route as owner, manager, front desk and housekeeping. The expected table is written in the test, and a route missing from it fails.
  - A person in two businesses, switching between them, never sees a name from the other one, including right after switching.
- [ ] **Step 2: Run everything:** `pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm e2e`. Expected: all PASS, including the older website tests. Fix what fails.
- [ ] **Step 3: Compare each screen with the mockup** at 375px and 1280px wide, from screenshots. Correct differences in layout, wording and order.
- [ ] **Step 4: Update the roadmap:** step 1 done, the migration number taken, `pnpm dev` also starts the console on 3001, and "Confirm email must be on in Supabase" for the first-deployment plan.
- [ ] **Step 5: Commit** `test: cover the console journey and roles`.

---

## Finished when

- A new owner goes from sign-up to a hotel with rooms and prices, on a phone, without help.
- An invited person joins with a link and sees only what their role allows, on screen and when calling the API directly.
- Everything typed is still there after signing in on another device.
- Every suite passes, and `pnpm dev` starts the whole product on this computer.
