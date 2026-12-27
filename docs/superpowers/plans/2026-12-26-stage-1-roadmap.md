# EasyBook Roadmap: Stack, Engines and Build Order

Specs:

- `docs/superpowers/specs/2026-12-26-easybook-stage-1-design.md` (approved)
- `docs/superpowers/specs/2026-12-26-easybook-additions-design.md` (approved; WhatsApp replies, reviews, pricing advice and EasyBook's landing page)
- `docs/superpowers/specs/2026-12-27-dashboards-design.md` (approved; hotel dashboard and admin panel, with its own build steps)
- `docs/superpowers/specs/2026-12-27-owner-dashboard-design.md` (approved; requests, shared folder, camps, experiences, taxis, groups, agents, companies)

EasyBook is several connected systems, so it is built in parts. Each part works and can be tested on its own.

## Stack

| Layer | Choice |
|---|---|
| Workspace | pnpm, Turborepo, TypeScript, Biome, Vitest, Playwright |
| `apps/web` | Next.js 16, React 19, Tailwind 4: EasyBook landing page, owner websites, booking flow |
| `apps/console` | Next.js 16, shadcn/ui, TanStack Query: PMS at `/app`, admin at `/admin` |
| `apps/api` | NestJS 12 on Fastify 5: every rule and permission |
| Worker | Same code as the API with a second entry point; BullMQ jobs |
| Data | Supabase in Mumbai: Postgres (Drizzle, row-level security), Auth, Storage |
| Redis | Queues, cache, live events |
| Hosting | Hostinger KVM 2 with Coolify; GitHub Actions builds images |
| Edge | Cloudflare: page cache, protection, owners' domains |
| Payments | Owner's Razorpay, UPI QR, cash. EasyBook's own Razorpay for plans only |
| WhatsApp | Meta Cloud API, with code from `ArnasDon/wacrm` built into `packages/whatsapp` |
| AI | Only reads WhatsApp messages and explains prices. It never sets a price or changes data |
| Mobile | Flutter apps in stages 2 and 3 |

```
packages/  contracts  domain  db  whatsapp  ui
apps/      api (+ worker)  web  console
```

## Engines

An engine is an API module. Names here are fixed, so parts can be planned separately.

| Engine | Job | Other engines call | Part |
|---|---|---|---|
| Pricing | Price and tax for a stay | `quoteStay` | 1 |
| Availability | Free rooms, no double booking | `AvailabilityService.search`, `InventoryRepo` | 1 |
| Bookings | Holds, requests, status changes | `HoldService.create`, `LifecycleService` | 1 |
| Events | Live screens, reliable follow-up work | `recordChange` writes `outbox` rows; `OutboxService.publishPending` sends them to `EventPublisher`. Part 5 adds `OutboxService.on(type, handler)` | 1, extended in 5 |
| Sites | Website content, publishing, domains, photos | `SitesService.publish`, `PhotosService` | 3 |
| Payments | Razorpay, UPI QR, cash, refunds | `PaymentsService.paidPaise(tenantId, folderId)`; events `payment.received`, `payment.claimed`, `refund.updated` | 4 |
| Billing | Guest bills, GST invoices, PDFs | `InvoicesService.documentUrl(tenantId, folderId, invoiceId)`; event `invoice.issued` | 4 |
| Folders | One place for each customer's bookings and requests | `openFolder`, `bookingChanged`, `FolderService` | D1 |
| Messaging | WhatsApp sending, codes, delivery | `MessagingService.queue`, `PhoneCodeService` | 5 |
| Check-in | Guest form and private ID photos | `CheckinService` | 5 |
| Plans | Limits, trial, renewals | `EntitlementsService` | 6 |
| Admin | Approval, suspension, settings | `AdminModule` | 6 |
| Calendar sync | iCal in and out | `CalendarSyncService` | 7 |
| Replies | Answers price questions on WhatsApp | `ReplyService.handleInbound` | 8 |
| Reviews | Verified reviews and owner replies | `ReviewsService` | 9 |
| Advice | Price suggestions | `AdviceService` | 10 |
| ChatGPT | Property setup by chat | `McpModule` | 11 |

## Build order

| Part | What works at the end | Needs | Plan |
|---|---|---|---|
| **1. Booking core** | API that cannot double-book | Nothing | [Written](2026-12-26-part-1-booking-core.md); done. Payments still have to call `LifecycleService.confirm` (Part 4) |
| **2. PMS web app** | Sign-up, rooms, drag calendar, check-in and out, housekeeping, team. First deployment | Part 1; hosting accounts | Write before building |
| **3. Websites and landing page** | EasyBook landing page, owner websites, gallery, editor, booking flow, domains | Part 1; Part 2's console shell for the editor | [Written](2026-12-26-part-3-websites-and-landing.md) |
| **4. Payments and invoices** | Razorpay, UPI QR, cash, refunds, GST invoices, all on the customer's folder | Parts 2 and 3; D1; CA review | Write after CA review |
| **5. WhatsApp messages and check-in** | Codes, booking messages, check-in form | Part 4; Meta approval | [Written](2026-12-26-part-5-and-8-whatsapp.md), Tasks 1 to 5 |
| **6. Admin and plans** | Approval queue, plans, renewals, plugins, tax rates, audit | Parts 4 and 5 | [Written](2026-12-26-part-6-admin.md) |
| **7. Calendar sync and launch** | iCal, reports, daily room counts for Part 10, load tests, backups, full journey tests | Parts 1 to 6 | Write before building; includes Task 1 of Part 10 |
| | **Launch** | | |
| **8. WhatsApp replies and inbox** | Automatic price answers with booking link; shared inbox | Parts 3 and 5; Meta Tech Provider approval | [Written](2026-12-26-part-5-and-8-whatsapp.md), Tasks 6 to 10 |
| **9. Guest reviews** | Review link, verified reviews, owner replies | Parts 3, 5 and 6; legal check of review rules | [Written](2026-12-26-part-9-reviews.md) |
| **10. Pricing advice** | Suggestions with Apply and Ignore | Parts 1, 2, 3, 5 and 6; some booking history | [Written](2026-12-26-part-10-pricing-advice.md) |
| **11. ChatGPT connection** | Add properties, prices and content from ChatGPT | Parts 1 to 3 and 6; OpenAI review | Write after a small login test |

Launch does not wait for Parts 8 to 11. Part 11 is still stage 1 work, as the approved design says. Part 8 comes first after launch, then D2 to D7 (below), because it solves the owners' daily problem. It can start earlier if Meta approves EasyBook sooner.

Plans written ahead are checked against the real code before their part starts. Names in the engine table change only by editing this file.

Stage 2 onward stays as designed: completing bookings inside WhatsApp, Flutter apps, marketplace, AI landing page builder.

## Owner dashboard, in steps

The [owner dashboard design](../specs/2026-12-27-owner-dashboard-design.md) adds these. Each gets its own plan just before it starts.

| Step | Covers | Needs |
|---|---|---|
| D1. Requests and folder | Requests list, phone entry, reminders, one folder for every booking. [Plan written](2026-12-28-requests-and-folder.md) | Part 1 Tasks 7 to 10; dashboards steps 1 and 2. **Before Part 4** |
| D2. Camps | Tents, seasons, prices per person | Parts 3 and 4; after Part 8 |
| D3. Experiences | Sessions, seats, guides | D2 |
| D4. Taxis | Vehicles, trips, driver link | D3, Part 5 |
| D5. Groups | Offers, joint holds, guest lists | D2 to D4 |
| D6. Travel agents | Agent page and prices | D5, Part 5 |
| D7. Companies | Pay later, money owed, statements | D6; CA check |

- **Order after launch, chosen by the client:** Part 8, D2 to D7, then Parts 9, 10 and 11.
- Part 3 also gains the "Ask us" form, more pages, SEO settings and destination pages.
- Part 6 also gains automatic plan renewal; payment links stay.
- Part 8 also opens a folder for each possible guest.

## Dashboards, in steps

The [dashboards design](../specs/2026-12-27-dashboards-design.md) splits Parts 2 and 6 into steps. Each gets its own plan just before it starts.

| Step | Covers | Needs |
|---|---|---|
| 1. Start | Part 2: sign-in, setup, team, rooms and prices, settings, housekeeping | Part 1 Task 6 |
| 2. Daily work | Rest of Part 2: Today, calendar, bookings, guests. First deployment follows as its own small plan | Part 1 Tasks 7 to 10 |
| 3. Admin | Part 6 Tasks 1, 3 and part of 6 | Step 1 |
| 3b. Approvals | Part 6 Task 2. Guests can then see a hotel and call it | Step 3; Part 3 Task 2 |
| 4. Money and the rest | Part 4 screens, Part 6 Tasks 4 to 6 | Parts 3 to 5 |

- Online booking stays off for the whole service until step 4. Public pages show "Call the hotel".
- The CA must check GST rates before the first GST-registered hotel uses step 2, not only before Part 4.

## Guest listing page, moved forward from stage 3

[Plan](2026-12-26-stays-landing-and-seed.md), built on branch `stays-landing`. It changes other parts:

- `/` is now the guest landing page and `/stays` the results page, with filters, sorting and counts. EasyBook's page for owners (Part 3) moves to `/for-hotels`.
- Part 1 Task 5 (database) is done. The API app, settings, errors and health check from Task 6 are done too; check the code before starting the rest of Task 6.
- Migrations up to `0007_stay_dates.sql` are taken, `0008` is used by the photo tour and `0009` by missed searches, `0010` by owner photos `0011` by the start of the owner app and `0012` by photos whose job was lost, so Part 3's becomes `0013` and later parts move on too. It extends the `property_photos` table that already exists.
- Stays can be browsed by category. A category is an amenity from `STAY_CATEGORIES`, so owners need no extra setting.
- "Tonight's offer" is a date price at least 5% below that weekday's usual price, while a room is free. Owners set it with the date prices of Part 1; there is no separate discount to build.
- Search by dates uses `listing_stay` in the database: price order and extra guests as in Part 1 Task 2, minimum nights, and one unit free on every night. It does not move other bookings to make space, so Task 7 may find a room where the search shows none, but never the other way round. Keep the two in step.
- Pricing advice (Part 10) can suggest cuts that qualify as "Tonight's offer". Client decision on 2026-12-27: tell the owner before Apply; the cut can still appear as an offer.
- Searches that found no room are recorded in `demand_misses` (`DemandService`, migration `0009`) when a guest checks dates on one stay's own page. Results pages add nothing, because every full stay they leave out would inflate demand. Each visitor's search counts once a day, and nothing about the visitor is stored. Owner websites (Part 3 Task 4) reuse it.
- "Trending" is the four most viewed stays of the last 7 days, counted once per visitor and day, with at least 20 views.
- `pnpm dev` starts everything locally and `pnpm seed` adds 24 demo stays.

## Client tasks to start now

| Task | Needed by |
|---|---|
| Hostinger KVM 2, Supabase, Cloudflare and GitHub accounts | Part 2 |
| Trademark and domain check for "EasyBook" | Part 3 |
| CA confirms GST rates, invoice format, numbering and timing | Part 4 |
| Razorpay test account, then live account for subscriptions | Part 4 |
| Meta business verification and WhatsApp number | Part 5 |
| Legal advice on guest ID storage, privacy policy, terms and guest reviews | Part 5; reviews by Part 9; policy also needed for Meta and OpenAI |
| Meta Tech Provider approval; check whether the WACRM Meta app already has it and may be used for EasyBook | Part 8 |
| **By 31 December 2026:** if WACRM or another app already uses WhatsApp with an Indian billing account, check in Meta Billing Hub that every account is in INR. Meta says it stops delivering messages for eligible accounts that are not | Existing WhatsApp apps |
| OpenAI developer account with verified identity | Part 11 |

## Owner app and photos, moved forward from Parts 2 and 3

Built on branch `owner-photos` from [dashboards, step 1](2026-12-27-dashboards-step-1-start.md) (Tasks 1, 2, 3, 5, 6 and 8) and [owner photos](2026-12-28-owner-photos.md).

- `apps/console` has sign-up, sign-in, setup, Rooms & prices and Photos. `pnpm dev` starts it on port 3001.
- Still open from dashboards step 1: invitations and Team, Housekeeping, Settings.
- Development sign-in works only with `DEV_SIGN_IN=1` and never in production. A live site needs Supabase, with "Confirm email" switched on: the email in the sign-in is trusted.
- Photos are kept on the computer in development and in Supabase Storage on a live site. See [photo storage](../../photo-storage.md). Neither Supabase sign-in nor storage has been tried on a real project yet.
- Part 3 Task 2 (Photos) is replaced by this.
