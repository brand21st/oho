# Requests and Shared Folder (Step D1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every request, from the website or a phone call, sits in one list until someone deals with it, and every booking belongs to one customer folder.

**Architecture:** A new `folders` module sits beside the booking engine. Each booking points to a folder; the engine reports each status change to it inside the same transaction. A one-minute worker job sends reminders and marks missed requests. The rules (when to remind, which label to show) are pure functions in `packages/domain`.

**Tech Stack:** NestJS 12, Drizzle, Postgres, BullMQ, Next.js 16, TanStack Query 5, shadcn/ui, nodemailer, Vitest, Playwright

**Spec:** `docs/superpowers/specs/2026-12-27-owner-dashboard-design.md`, sections 4 (menu, roles), 5, 6, 14 (first row), 15 (Today, Requests settings) and 18. Screen look: `docs/superpowers/specs/2026-12-27-dashboards-design.md` section 4.

## Before starting

- **Build method, chosen by the client on 2026-12-28:** superpowers:subagent-driven-development. A fresh helper for each task, a reviewer after each, and a review of the whole branch at the end.
- **Needs, merged into one branch:** Part 1 Tasks 7 to 10, and dashboards steps 1 and 2. On 2026-12-28 Tasks 7 to 9 were unfinished in the `stays-landing` worktree, dashboards step 1 was planned, and step 2 had no plan.
- Compare the names below with the merged code first. They come from the unfinished code: `insertBooking` (`booking.store.ts`), `LifecycleService.move`, `InventoryRepo.expireDue`, `HoldService.byToken`, `recordChange`. If one has changed, correct this plan before Task 1.
- Work in a new worktree on branch `owner-d1-requests`.
- **Finish before Part 4 starts.** Payments and invoices attach to the folder made here.

## Global Constraints

- The global constraints of `2026-12-27-dashboards-step-1-start.md` apply: rules in the API only, other businesses get `NOT_FOUND`, exact dependency versions, plain wording in `messages/en.json`, 360px, WCAG AA, nothing shown as saved before the API confirms, forced row-level security on every new table.
- Opening or reading a folder never changes it.
- Names, phones and what the customer wrote never go into `audit_log`, `outbox`, Redis, emails or server logs.
- Reminders go after 15 minutes, 1 hour, then every 2 hours, only between 07:00 and 22:00 India time. The owner can change these.
- Close reasons: `too_expensive`, `no_space`, `no_reply`, `changed_plans`, `not_real`, `other`.
- No paid amounts, "to pay" or collect buttons before Part 4. The folder shows the total only.
- Lock order: property, then booking, then folder. Two folders are locked in ID order.
- Double-booking rules do not change.

## Review Focus

1. **The internet drops while a call is being saved, and staff press Save again:** one request is saved and nothing typed is lost (Tasks 4 and 7).
2. **Two people answer the same request at once:** the second sees who has just answered, and nothing breaks (Tasks 4 and 8).
3. **The assigned person leaves the team or loses access:** reminders go to the owner and managers instead of nobody (Task 6).
4. **The worker was off for hours:** each person gets one reminder, not a burst (Task 6).
5. **A caller's number is a landline or mistyped:** a landline with its area code is accepted; an unusable number gets a message at the field, and the rest stays typed (Task 7).

## Decisions made in this plan

- **A website booking request ends when its check-in day ends in India, not after 12 hours.** This is done with `expires_at`, so the engine's expiry code stays as it is. `request_hours` now only decides when the guest is told that the hotel has not replied.
- `property_id` on folders is required here. Part 8 relaxes it for chats under "Which property?".
- After 180 days, a folder without a booking has its name, phone and texts erased. The empty row stays, so analytics keeps its counts.
- If staff answered and the wanted date passes without a booking, the folder closes with `no_reply`. If nobody answered, it is **Missed**.
- "Requests" in analytics are folders that arrived as a question. A walk-in confirmed on the spot is not one.
- Folders can be joined only when both have the same phone or one has none, because joined bookings become visible through one private link.
- **The "Ask us" form is built with the website in Part 3**, which calls `FolderService.open` with source `website_form`. An open public address without a form would only attract spam.
- Email needs `SMTP_URL`. Without it, development saves emails in `.data/emails`; production refuses to start.

## File Structure

```
packages/domain/src/folders.ts                  label and reminder rules
packages/contracts/src/folders.ts               request and answer shapes
packages/db/migrations/NNNN_folders.sql
apps/api/src/folders/
  folder.store.ts        openFolder, bookingChanged: called by the booking engine
  folder.service.ts      open, answer, close, join, assign
  folder.queries.ts      list, detail, find by phone
  folder.controller.ts
  folder.jobs.ts         reminders, missed, erase
  request-stats.service.ts
apps/api/src/common/email.ts
apps/console/app/app/[propertyId]/{requests,analytics}/page.tsx
apps/console/components/{requests,folder,analytics}/**
```

---

### Task 1: Rules for labels and reminders

**Files:**
- Create: `packages/domain/src/folders.ts`
- Modify: `packages/domain/src/index.ts`
- Test: `packages/domain/test/folders.test.ts`

**Interfaces:**
- Consumes: `BookingStatus`, `LocalDate`
- Produces:

```ts
type FolderLabel = 'needs_answer' | 'waiting_customer' | 'confirmed' | 'finished' | 'closed' | 'missed'
folderLabel(f: { needsAnswerSince: Date | null; closedAt: Date | null; missedAt: Date | null
  hasOpenWish: boolean; bookings: BookingStatus[] }): FolderLabel
interface ReminderTimes { firstMinutes: number; secondMinutes: number; repeatMinutes: number; from: string; until: string }  // 'HH:MM'
nextReminderAt(i: { since: Date; sent: number; lastSentAt: Date | null; times: ReminderTimes }): Date
endOfIndiaDay(date: LocalDate): Date
```

- [ ] **Step 1: Write the failing tests.** Times below are India time; `at` turns them into a `Date`.

```ts
const times = { firstMinutes: 15, secondMinutes: 60, repeatMinutes: 120, from: '07:00', until: '22:00' }
const at = (t: string) => new Date(`2027-01-${t}:00+05:30`)
const next = (since: string, sent = 0, last: string | null = null) =>
  nextReminderAt({ since: at(since), sent, lastSentAt: last ? at(last) : null, times })
expect(next('04T10:00')).toEqual(at('04T10:15'))
expect(next('04T10:00', 1, '04T10:15')).toEqual(at('04T11:00'))
expect(next('04T10:00', 2, '04T11:00')).toEqual(at('04T13:00'))
expect(next('04T21:45')).toEqual(at('04T22:00'))
expect(next('04T21:50')).toEqual(at('05T07:00'))
expect(next('04T23:00')).toEqual(at('05T07:00'))
expect(next('04T23:00', 1, '05T07:00')).toEqual(at('05T07:45'))
expect(next('04T03:00')).toEqual(at('04T07:00'))
expect(endOfIndiaDay('2027-01-04')).toEqual(new Date('2027-01-04T18:30:00Z'))
```

  `folderLabel`, in this order: `closedAt` gives `closed`; `missedAt` gives `missed`; `needsAnswerSince` gives `needs_answer`, even beside a confirmed booking; a `requested` or `awaiting_payment` booking or an open wish gives `waiting_customer`; `confirmed` or `checked_in` gives `confirmed`; `checked_out` or `no_show` gives `finished`; anything else, including no bookings, gives `closed`.
- [ ] **Step 2: Run** `pnpm --filter @easybook/domain test`. Expected: FAIL.
- [ ] **Step 3: Implement.** The gap before each reminder is counted from the last one actually sent, or from `since` for the first: `firstMinutes`, then `secondMinutes - firstMinutes`, then `repeatMinutes`. A time outside the hours moves to the next `from`.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add folder label and reminder rules`.

### Task 2: Database, permissions and shapes

**Files:**
- Create: `packages/db/migrations/NNNN_folders.sql`, `packages/contracts/src/folders.ts`
- Modify: `packages/db/src/schema.ts`, `packages/contracts/{package.json,src/roles.ts,src/errors.ts,src/schemas.ts}`, `apps/api/src/events/record.ts`
- Test: `packages/db/test/folders.test.ts`, `packages/db/test/security.test.ts`, `packages/contracts/test/{roles,folders}.test.ts`

**Interfaces:**
- Produces, in `@easybook/contracts/folders`:

```ts
type FolderSource = 'website' | 'website_form' | 'phone' | 'walk_in'       // Parts 5 to 8 and D6 add more
type Want = 'room' | 'group' | 'camp' | 'experience' | 'taxi' | 'other'
type CloseReason = 'too_expensive' | 'no_space' | 'no_reply' | 'changed_plans' | 'not_real' | 'other'
type NeedReason = 'new_request' | 'did_not_pay' | 'remind_me'
wishSchema        // strict { want: Want, text: 1..500, fromOn?: date, untilOn?: date >= fromOn, people?: 1..500 }
openFolderSchema  // strict { name?: 1..120, phone?: phoneSchema, source: 'phone' | 'walk_in', wish: wishSchema, answered: boolean }
                  // at least one of name and phone
requestSettingsSchema  // strict { firstMinutes: 5..240, secondMinutes: > first, up to 480, repeatMinutes: 30..720,
                       //   from, until: 'HH:MM' with from < until, to: 'owner_and_managers' | 'owner' }
```

- Permissions: `request.manage` for owner, manager and front desk; `analytics.view` for owner and manager. Error code `FOLDER_BUSY` 409.
- `ChangeEvent.type` and the live event type gain `'folder.changed'`, with `folderId`. `recordChange` accepts `entityType: 'folder'`. The housekeeping stream never carries it.
- Tables:

| Table | Columns beyond `id`, `tenant_id`, `created_at`, `updated_at` |
|---|---|
| `folders` | `property_id`, `source`, `contact_name`, `phone_e164`, `assigned_to` (member; set null when removed), `requested_at`, `first_answered_at`, `answered_by`, `needs_answer_since`, `need_reason`, `reminders_sent` default 0, `last_reminded_at`, `next_reminder_at`, `remind_at`, `lapses_at`, `missed_at`, `closed_at`, `close_reason`, `erased_at`, `created_by`, `idempotency_key`, `request_hash` |
| `folder_items` | `folder_id`, `kind` (`wish`, `note`), `want`, `text`, `from_on`, `until_on`, `people`, `booking_id` (what the wish became), `removed_at` |
| `bookings` | gains `folder_id`, not null, same tenant |
| `properties` | gains `request_settings` jsonb, with the Global Constraints values as default |

- Database checks: a folder has a name or phone unless `erased_at` is set; `need_reason` is present exactly when `needs_answer_since` is; `close_reason` exactly when `closed_at` is; unique `(property_id, idempotency_key)`.
- Definer function `due_folders(p_now timestamptz, p_max int)` returning tenant, property and folder ID where the least of `next_reminder_at`, `remind_at` and `lapses_at` is at or before `p_now`, oldest first, with an index for it. Revoked from `public`, granted to `easybook_app`.

- [ ] **Step 1: Write the failing tests.**
  - Migrating a database that already holds bookings in every status gives each exactly one folder with the same name, phone, source and creation time. Totals and quotes are byte for byte the same. Older `requested` bookings get `needs_answer_since`; the rest do not.
  - Each check above refuses a bad row. A booking cannot point to another tenant's folder.
  - Removing a member sets `assigned_to` to null and keeps the folder.
  - `due_folders` returns only due rows and works without a tenant set.
  - Role table: front desk has `request.manage` but not `analytics.view`; housekeeping has neither.
  - `openFolderSchema` refuses a request without name and phone, an empty `text`, and `untilOn` before `fromOn`.
  - Add both tables to `fillTenant` in the security test.
- [ ] **Step 2: Run** `pnpm --filter @easybook/contracts --filter @easybook/db test`. Expected: FAIL.
- [ ] **Step 3: Implement.** In the migration, an old booking's folder uses the booking's own ID, which makes the link one update. Then set `folder_id` to not null.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add folder tables and permissions`.

### Task 3: Every booking has a folder

**Files:**
- Create: `apps/api/src/folders/folder.store.ts`
- Modify: `apps/api/src/bookings/{booking.store,hold.service,lifecycle.service}.ts`, `apps/api/src/availability/inventory.repo.ts`
- Test: `apps/api/test/folder-bookings.test.ts`, `apps/api/test/{holds,lifecycle}.test.ts`

**Interfaces:**
- Consumes: `nextReminderAt`, `endOfIndiaDay`
- Produces:

```ts
openFolder(tx: Tx, i: { tenantId: string; propertyId: string; source: FolderSource; name: string | null; phone: string | null
  now: Date; needsAnswer: boolean; lapsesAt: Date | null; createdBy?: string; idempotencyKey?: string; requestHash?: string }): Promise<{ id: string }>
needAnswer(tx: Tx, folderId: string, reason: NeedReason, now: Date): Promise<void>      // starts reminders again
markAnswered(tx: Tx, folderId: string, by: string | null, now: Date): Promise<void>     // stops them
bookingChanged(tx: Tx, booking: BookingRow, from: BookingStatus, by: string | null, now: Date): Promise<void>
```

- `NewBooking` gains `folderId?: string`. Without it, `insertBooking` opens a folder.

- [ ] **Step 1: Write the failing tests.**
  - A website hold opens a folder that does not need an answer. A request-mode booking opens one that does, with `requested_at` set. A staff walk-in opens one that does not.
  - Approve, decline and staff cancel mark the folder answered, by that person. So does a guest cancelling their own request, with no person.
  - A hold that runs out after a staff approval sets `needs_answer_since` with `did_not_pay`. A website hold that simply runs out does not: nobody had promised anything.
  - A request made at 10:00 for check-in on 10 January is still `requested` 13 hours later and can be approved. It ends as `expired` when 10 January ends in India.
  - The guest's booking answer has `replyLate: false` at 11 hours, and `true` with the hotel's phone number at 13.
  - The same idempotency key sent 10 times at once: one booking and one folder.
  - If the booking fails with `ROOM_UNAVAILABLE`, no folder is left behind.
  - The existing concurrency tests still pass, run 10 times.
- [ ] **Step 2: Run** `pnpm --filter @easybook/api test folder-bookings holds lifecycle`. Expected: FAIL.
- [ ] **Step 3: Implement.** Call `bookingChanged` from exactly two places: `LifecycleService.move` and the loop in `InventoryRepo.expireDue`. "After a staff approval" means the audit log has `booking.approve` for that booking. Update the old test that expects a 12-hour expiry.
- [ ] **Step 4: Run** `pnpm --filter @easybook/api test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: give every booking a folder`.

### Task 4: Requests API

**Files:**
- Create: `apps/api/src/folders/{folder.service,folder.queries,folder.controller}.ts`
- Modify: `apps/api/src/app.ts`, `packages/contracts/src/folders.ts`
- Test: `apps/api/test/folders.test.ts`

**Interfaces:**
- Produces:

```ts
interface FolderRow { id: string; label: FolderLabel; name: string | null; phone: string | null; source: FolderSource
  summary: { want: Want; text: string; fromOn: string | null; untilOn: string | null; people: number | null }
  itemCount: number; totalPaise: number; needsAnswerSince: string | null; needReason: NeedReason | null
  remindAt: string | null; assignedTo: { memberId: string; name: string | null } | null; erased: boolean }
interface FolderDetail extends FolderRow { bookings: { id: string; reference: string; listingName: string; checkIn: string; checkOut: string
    status: BookingStatus; totalPaise: number }[]
  wishes: Wish[]; notes: Note[]; otherOpen: FolderRow[]; closeReason: CloseReason | null
  lastAnswer: { at: string; name: string | null } | null; history: { at: string; name: string | null; action: string }[] }
```

  `Wish` is `wishSchema` plus `id` and `bookingId`; `Note` is `{ id, text, createdAt }`. `totalPaise` adds bookings that are awaiting payment, confirmed, in room or checked out.

| Endpoint | Notes |
|---|---|
| `GET /api/properties/:id/folders?view=needs_answer\|waiting\|all&q&cursor` | 50 at a time, with counts for the first two views. `needs_answer` shows the oldest first, then Missed from the last 30 days |
| `GET /api/properties/:id/folders/by-phone?phone` | open folders with that number |
| `POST /api/properties/:id/folders` | `openFolderSchema`; needs an `Idempotency-Key` header |
| `GET /api/folders/:id` | `FolderDetail`, `no-store` |
| `PATCH /api/folders/:id` | `{ name?, phone?, assignedTo? }`; `assignedTo` may be null |
| `POST /api/folders/:id/{wishes,notes}`, `PATCH, DELETE /api/folder-items/:id` | |
| `POST /api/folders/:id/answered` | `{ how: 'replied' \| 'no_answer_needed' }` |
| `POST /api/folders/:id/remind` | `{ at }`, from 5 minutes to 365 days ahead |
| `POST /api/folders/:id/close`, `.../reopen` | close takes `{ reason }` |
| `POST /api/folders/:id/join` | `{ intoFolderId }` |

All need `request.manage`.

- [ ] **Step 1: Write the failing tests.**
  - Phone number and one line save in one call and show first in `needs_answer`. Name alone also works. With `answered: true` it goes to `waiting`.
  - The same key sent 5 times at once makes one folder; the same key with other details returns `IDEMPOTENCY_MISMATCH`.
  - Three people opening a folder leave it in `needs_answer`, and `updated_at` unchanged.
  - Each of these alone takes it out: `answered` both ways, `remind`, `close`, approving and declining. `needs_answer_since`, `next_reminder_at` and `need_reason` become null, and `first_answered_at` is set once and never moved.
  - `no_answer_needed` is refused with `INVALID_TRANSITION` while a booking is `requested`: that needs yes, no or a reply.
  - Close is refused with `FOLDER_BUSY` and lists the booking numbers while any booking is requested, awaiting payment, confirmed or in room. No booking changes.
  - Two people answering at once both get 200; `lastAnswer` names the first.
  - Join moves bookings, wishes and notes, keeps the earlier `requested_at`, closes the empty folder and leaves the total equal to the sum. Different phones, different properties, or a closed target are refused. Two opposite joins at once do not deadlock.
  - Reopening a closed or missed folder puts it in Waiting with no date to lapse. Staff set a new date or reminder.
  - `q` finds by name, part of a phone number, or booking reference, without case.
  - `assignedTo` accepts only a member with access to the property and `request.manage`.
  - Front desk limited to another property gets 404 on every route; housekeeping gets 403; another business gets 404.
  - After every action, `audit_log` and `outbox` contain no name, phone or text from the test data.
- [ ] **Step 2: Run** `pnpm --filter @easybook/api test folders`. Expected: FAIL.
- [ ] **Step 3: Implement.** Each action locks the folder row, writes one audit row and one `folder.changed` event. A wish without a booking sets `lapses_at` to the end of its `untilOn`, or `fromOn`; the latest wish counts, and no date means it never lapses.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add requests api`.

### Task 5: From request to booking, and the customer's page

**Files:**
- Modify: `packages/contracts/src/schemas.ts` (staff booking body), `apps/api/src/bookings/{staff-bookings.service,hold.service}.ts`
- Test: `apps/api/test/folder-to-booking.test.ts`

**Interfaces:**
- Consumes: Part 1's `POST /api/properties/:id/bookings`
- Produces: its body gains `folderId?` and `wishId?`. `GET /api/public/bookings/:token` gains:

```ts
folder: { totalPaise: number; items: { reference: string; listingName: string; checkIn: string; checkOut: string
  status: BookingStatus; totalPaise: number; accessToken: string }[] }     // the booking itself included
```

- [ ] **Step 1: Write the failing tests.**
  - A wish turned into a booking: the booking is in that folder, the wish keeps its `bookingId`, the folder is answered, and `requested_at` stays.
  - A second room added to the folder makes one folder, two bookings and one total.
  - A folder without a phone gets the one entered with the booking. A different phone from the folder's is refused with 422 on `phone`.
  - A wish already turned into a booking, a closed folder, or a folder of another property is refused, and no booking is made.
  - The guest link of one booking shows both. After one is cancelled, the total drops by exactly that booking and the other is unchanged.
  - The guest's answer has no staff names, notes, wishes or assigned person.
- [ ] **Step 2: Run** `pnpm --filter @easybook/api test folder-to-booking`. Expected: FAIL.
- [ ] **Step 3: Implement.** Staff notes are never part of any public query.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: turn requests into bookings`.

### Task 6: Reminders, missed requests and erasing

**Files:**
- Create: `apps/api/src/folders/folder.jobs.ts`, `apps/api/src/common/email.ts`
- Modify: `apps/api/src/{worker-app,common/config}.ts`, `apps/api/package.json`, `.env.example`
- Test: `apps/api/test/folder-jobs.test.ts`, `apps/api/test/config.test.ts`

**Interfaces:**
- Produces:

```ts
interface EmailSender { send(i: { to: string; subject: string; text: string }): Promise<void> }   // Part 6 uses this one
SmtpEmailSender, FileEmailSender, MemoryEmailSender
class FolderJobs {
  sweep(limit: number): Promise<{ reminded: number; missed: number; closed: number }>   // every minute
  sendReminder(i: { memberId: string; propertyId: string; folderIds: string[] }): Promise<void>
  eraseOld(now: Date): Promise<number>                                                  // daily
}
```

- Config: `SMTP_URL`, `EMAIL_FROM`, `CONSOLE_URL`.

Email text:

```
Subject: 3 requests are waiting at Hotel Ochre
Waiting longest: a taxi request, since 14:10.
Open them: {CONSOLE_URL}/app/{propertyId}/requests
```

- [ ] **Step 1: Write the failing tests**, moving the test clock.
  - A request at 10:00 sends at 10:15, 11:00 and 13:00. Answered at 10:14, it sends nothing.
  - A request at 23:00 is in the 07:00 email.
  - Three waiting requests make one email for each person, with the number 3.
  - The assigned person alone gets the first reminder; from the second on, the owner gets it too. Unassigned: owner and managers with access to that property. With `to: 'owner'`, only the owner.
  - The assigned person was removed or can no longer open the property: owner and managers get it.
  - After five hours without the worker, one sweep sends one email for each person, and the next reminder is two hours later at the earliest.
  - Two workers at once send one email for each person. A failed send is retried and does not stop other people's.
  - `remind_at` reached: the folder needs an answer again with `remind_me`.
  - A wanted date passed: unanswered becomes Missed and stops reminders; answered closes with `no_reply`; a folder with a confirmed booking is untouched.
  - `eraseOld` clears name, phone and item texts 180 days after closing or being missed, only for folders that never had a booking. Running twice is safe.
  - Neither the email nor the queue job contains a customer's name, phone or text. The job holds IDs only.
  - Production without `SMTP_URL` refuses to start and names it.
- [ ] **Step 2: Run** `pnpm --filter @easybook/api test folder-jobs config`. Expected: FAIL.
- [ ] **Step 3: Implement.** `sweep` reads `due_folders`, then handles each property in one transaction with `for update skip locked`, ends due bookings with the engine's own `expireDue` before looking at dates, puts the email jobs in the queue and sets `next_reminder_at` before committing. Find the address when sending, and check again that something is still waiting.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: remind staff about unanswered requests`.

### Task 7: Requests screen and phone entry

**Files:**
- Create: `apps/console/app/app/[propertyId]/requests/page.tsx`, `apps/console/components/requests/{request-list,request-row,phone-call-form,waiting-bar}.tsx`
- Modify: `apps/console/components/shell/**`, `apps/console/messages/en.json`
- Test: `apps/console/e2e/requests.spec.ts`

**Interfaces:**
- Consumes: Task 4's endpoints, `requestSettings` from `GET /api/properties/:id`; the live event reader from dashboards step 2
- Produces: `<RequestRow row={FolderRow} />`, used by Today in Task 8

- [ ] **Step 1: Write the failing tests**, on computer and phone.
  - Requests is second in the menu, with a count of those that need an answer. The phone bar is Today, Requests, Calendar, Bookings, More. Housekeeping staff keep their own first screen and see no Requests.
  - Tabs: Needs your answer, Waiting, All. Each row shows waiting time in words, name or phone, what they want, source, and one main button.
  - "+ Phone call" opens from any screen by button and by pressing `N` outside a text field. Phone, one line, Save: three actions, with the phone field focused first.
  - Typing a number with an open folder offers "Ravi already has an open request. Add to it?" Both choices work.
  - `0484 235 1234` is accepted. `12345` shows a message at the field and keeps everything typed.
  - The answer to Save is cut off and Save is pressed again: one request.
  - Closing the form with typed text asks first.
  - A request made in one browser appears in another within a second, and announces itself politely to screen readers.
  - A bar on every screen says "2 requests have waited over 15 minutes" and opens the list. It goes away when they are answered.
  - An empty list says "Nothing is waiting for you."
  - `checkPage` passes with the form open.
- [ ] **Step 2: Run** `pnpm --filter @easybook/console e2e requests`. Expected: FAIL.
- [ ] **Step 3: Implement.** The bar uses the property's own first reminder time. "What they want" is a row of buttons, with Room chosen first.
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add requests screen and phone entry`.

### Task 8: Folder panel, Today and reminder settings

**Files:**
- Create: `apps/console/components/folder/{folder-panel,folder-actions,close-dialog,join-dialog}.tsx`, `apps/console/components/settings/request-settings.tsx`
- Modify: Today, the booking panel and the New booking form from dashboards step 2; the settings page
- Test: `apps/console/e2e/folder.spec.ts`

**Interfaces:**
- Consumes: Tasks 4 and 5; the New booking form
- Produces: panel address `?folder=<id>`

- [ ] **Step 1: Write the failing tests.**
  - The panel shows contact, items with their status, total, notes, assigned person and history. Back closes it. It says nothing about paid amounts.
  - "Make booking" on a room wish opens New booking with name, phone, dates and people filled in. After saving, the panel shows the booking in the same folder.
  - Message opens WhatsApp with a greeting ready, then asks "Did you send it?" Yes marks it answered. Without a phone, the button is not shown.
  - Remind me offers In 1 hour, This evening, Tomorrow morning and a chosen time. Choices already past are not offered.
  - A folder can be assigned to a colleague who may open it, or to nobody. The list shows whose it is.
  - A second folder of the same person is offered for joining; the dialog shows what will move before it happens.
  - Close asks for a reason. With a confirmed booking it explains that the booking must be cancelled first, and links to it.
  - If a colleague answered while the panel was open, pressing an action says "Asha answered this at 14:20" and shows the new state.
  - The booking panel links to its folder. A folder with one ordinary booking opens the booking panel, so daily work gains no extra step.
  - Today shows up to five waiting requests under "Needs your answer", oldest first, with "See all". With none, the panel says so in one line.
  - Owner and manager can change reminder times, saved through `PATCH /api/properties/:id` as `requestSettings`, and who gets them; front desk cannot open the page. `until` before `from` is refused at the field.
  - `checkPage` passes with each dialog open.
- [ ] **Step 2: Run** `pnpm --filter @easybook/console e2e folder`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm --filter @easybook/console e2e`. Expected: PASS, including step 2's tests.
- [ ] **Step 5: Commit** `feat: add folder panel and reminder settings`.

### Task 9: Request numbers

**Files:**
- Create: `apps/api/src/folders/request-stats.service.ts`, `apps/console/app/app/[propertyId]/analytics/page.tsx`, `apps/console/components/analytics/**`
- Modify: `apps/api/src/folders/{folder.controller,folder.queries}.ts`
- Test: `apps/api/test/request-stats.test.ts`, `apps/console/e2e/analytics.spec.ts`

**Interfaces:**
- Produces:

```ts
interface RequestStats { received: number; answered: number; missed: number; waiting: number; becameBooking: number
  medianAnswerMinutes: number | null; closed: Record<CloseReason, number>
  bySource: Partial<Record<FolderSource, number>>; byWant: Partial<Record<Want, number>> }
```

- `GET /api/properties/:id/analytics/requests?from&to` with `analytics.view` → `{ now: RequestStats; before: RequestStats }`. Dates are India dates by `requested_at`, at most 366 days; `before` is the same number of days just before.
- `GET /api/properties/:id/folders` gains `requestedFrom`, `requestedTo`, `outcome` (`answered`, `missed`, `waiting`, `booked`, or a close reason), `source` and `want`.

- [ ] **Step 1: Write the failing tests.**
  - A seeded month gives exactly these numbers, worked out by hand in the test. A walk-in confirmed at once is not counted.
  - `received` equals `answered + missed + waiting`: missed has `missed_at`; answered has `first_answered_at` and is not missed; waiting is the rest.
  - For every number, the list with the same filter has that many rows.
  - A request at 23:50 India time on 31 January counts in January.
  - After erasing, the numbers are the same and the list shows "Details deleted".
  - Fewer than 5 requests: the screen shows the numbers but says "Too few requests to compare yet" and no change against the period before.
  - Front desk gets 403 and has no menu entry.
  - Tapping a number opens its list; Back returns to the same dates.
- [ ] **Step 2: Run the two test files.** Expected: FAIL.
- [ ] **Step 3: Implement.** Use the `dataviz` skill for the screen. Order: missed first, then time to answer, then the rest. Periods: 7 days, 30 days, this month, last month, chosen dates.
- [ ] **Step 4: Run the two test files.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: show request numbers`.

### Task 10: Whole journey, speed and handover

**Files:**
- Create: `apps/console/e2e/requests-journey.spec.ts`, `apps/api/scripts/bench-folders.ts`
- Modify: `apps/api/test/roles.test.ts`, `docs/superpowers/plans/2026-12-26-stage-1-roadmap.md`

- [ ] **Step 1: Write the journey test**, on computer and phone: front desk saves a call for a room; the test clock passes 15 minutes and the bar appears; the manager opens it, makes the booking, then adds a second room; the guest link shows both; one is cancelled; a second call is closed as "too expensive"; Analytics shows two received, two answered.
- [ ] **Step 2: Add every new route to the role table** in `roles.test.ts`.
- [ ] **Step 3: Write the speed check.** 5,000 folders in one property, 200 list requests across the three views and search, finishing within 60 seconds. It fails when the 95th percentile is over 300 ms.
- [ ] **Step 4: Run everything:** `pnpm lint && pnpm typecheck && pnpm test && pnpm build && pnpm e2e`, then `pnpm --filter @easybook/api exec tsx --conditions=@easybook/source scripts/bench-folders.ts`. Expected: all PASS.
- [ ] **Step 5: Update the roadmap:** D1 done, the migration number taken, `SMTP_URL` needed at first deployment, and any name that differs from this plan.
- [ ] **Step 6: Commit** `test: cover the requests journey`.

---

## Finished when

- A phone call is saved with a number and one line, and stays in the list until someone deals with it.
- No request leaves the list by itself except as Missed, where it can still be seen.
- Every booking, old and new, has exactly one folder, and no price has changed.
- Every suite passes, and Part 4 can attach payments to `folders.id`.

## Left for later parts

| What | Where |
|---|---|
| "Ask us", taxi and group forms on the website | Part 3; D4; D5 |
| Payments, amount to pay and invoices on the folder | Part 4 |
| Reminders on WhatsApp | Part 5 |
| Chats that open folders, "Which property?" | Part 8 |
