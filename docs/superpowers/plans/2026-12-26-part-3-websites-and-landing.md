# Websites and Landing Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** EasyBook's landing page, plus a fast booking website for every property that its owner can edit and publish.

**Architecture:** One Next.js app, `apps/web`, serves every hostname. `proxy.ts` sends EasyBook's main domain to the landing page and all other hosts to the owner website renderer. Website content is validated JSON sections stored by the API; pages are cached as HTML at Cloudflare, while prices and availability load live.

**Tech Stack:** Next.js 16.5, React 19.3, Tailwind 4.3, next-intl 4.17, motion 15, sharp 0.35, Playwright 1.66, Lighthouse CI, Supabase Storage, Cloudflare API

**Spec:** `docs/superpowers/specs/2026-12-26-easybook-stage-1-design.md`, sections 13 (guest website, approval) and 15; `docs/superpowers/specs/2026-12-26-easybook-additions-design.md`, section D and "Needed early" in section C. Part order: `docs/superpowers/plans/2026-12-26-stage-1-roadmap.md`.

**Needs:** Part 1 complete. Task 6 also needs Part 2's console shell and login.

## Global Constraints

- Part 1's Global Constraints apply: paise, `YYYY-MM-DD` Asia/Kolkata dates, injected `Clock`, `tenant_id` with forced row-level security, explicit `@Inject`, `BRAND` for the product name.
- Browsers call only the API. The one exception is uploading a photo to a signed Supabase Storage URL issued by the API.
- Cached HTML never contains a price, availability or personal data.
- New error codes named in a task are added to `packages/contracts/src/errors.ts` in that task, and new permissions to `roles.ts`.
- Owner text is plain text. No HTML, scripts or embeds are accepted or rendered.
- All interface text lives in `apps/web/messages/en.json`.
- Animation stops under `prefers-reduced-motion`. Text contrast is at least 4.5:1; touch targets are at least 44 px.
- Public pages load at most 170 kB of compressed JavaScript. Maps load only when tapped.
- The look is original to EasyBook. Do not copy Airbnb's layouts, colours, icons, text or images.
- The landing page makes no claim that is not live and shows no invented numbers, reviews or logos.

## Review Focus

1. **Owner edits while a guest is midway through booking:** the guest's dates, details and held price stay (Task 5).
2. **Room sells out while its page is open:** the page says so and suggests other rooms or dates (Task 5).
3. **Owner picks a pale brand colour:** button text stays readable (Task 3).
4. **iPhone HEIC photo or a photo with GPS data:** converts to a normal image without location (Task 2).
5. **Owner's domain is set up wrongly or removed later:** the EasyBook address keeps working and the owner sees what to fix (Task 7).

## Decisions made in this plan

- Main domain comes from `SITE_DOMAIN`. Property sites are `{slug}.{SITE_DOMAIN}`. Reserved slugs: `www`, `app`, `admin`, `api`, `mail`, `static`, `cdn`, `help`, `status`, `blog`.
- Owners' domains use Cloudflare custom hostnames. The owner adds one CNAME record.
- Cached pages are cleared by listing their URLs, because each site has few pages and this works on every Cloudflare plan.
- Payment options arrive in Part 4. Until then `PaymentPanel` shows the held booking and countdown. No website is made public before Part 4 is finished.
- Landing page palette: ink `#12372A`, paper `#FBFAF5`, marigold `#E8A317` (never for text on paper). Headings use Bricolage Grotesque and body text uses Instrument Sans, both self-hosted.

## File Structure

```
packages/contracts/src/site.ts            section schemas and limits
packages/domain/src/theme.ts              readable colour choices
packages/db/migrations/0003_sites.sql
packages/ui/                              shared tokens and small components
apps/api/src/sites/
  sites.service.ts  sites.controller.ts  photos.service.ts  photo.processor.ts
  domains.service.ts  site-cache.ts  demand.service.ts  public-sites.controller.ts
apps/web/
  proxy.ts  messages/en.json  lib/api.ts
  app/(marketing)/          page.tsx  privacy/  terms/  sitemap.ts
  app/s/[host]/             layout.tsx  page.tsx  rooms/[slug]/  book/  sitemap.xml/  robots.txt/
  app/b/[token]/            guest's own booking
  app/preview/[token]/
  components/sections/      one file per section type
  components/booking/       date-guest-picker  live-price  price-calendar  booking-form  payment-panel
  components/marketing/     one file per landing section
apps/console/app/app/website/   editor
```

---

### Task 1: Website content, drafts and publishing API

**Files:**
- Create: `packages/contracts/src/site.ts`, `packages/db/migrations/0003_sites.sql`, `apps/api/src/sites/{sites.service,sites.controller,public-sites.controller,site-cache}.ts`
- Modify: `packages/contracts/src/{index,errors,roles}.ts`, `packages/db/src/schema.ts`, `apps/api/src/app.module.ts`
- Test: `packages/contracts/test/site.test.ts`, `apps/api/test/sites.test.ts`

**Interfaces:**
- Consumes: `withTenant`, `Actor`, `assertPropertyAccess`, `RequirePermission`, `seedHotel`
- Produces:

```ts
type SiteTemplate = 'hotel' | 'resort' | 'homestay'
type FontPair = 'classic' | 'modern' | 'warm'
type SiteSection =
  | { id: string; type: 'hero'; heading: string; subheading: string; photoId: string | null }
  | { id: string; type: 'rooms'; heading: string }
  | { id: string; type: 'gallery'; heading: string; photoIds: string[] }        // max 40
  | { id: string; type: 'amenities'; heading: string; items: AmenityKey[] }
  | { id: string; type: 'about'; heading: string; body: string }                // max 3000
  | { id: string; type: 'location'; heading: string; address: string; lat: number | null; lng: number | null; directions: string }
  | { id: string; type: 'faqs'; heading: string; items: { question: string; answer: string }[] } // max 20
  | { id: string; type: 'contact'; heading: string; phone: string; email: string | null }
interface SiteContent {
  template: SiteTemplate
  theme: { primary: string; fontPair: FontPair; logoPhotoId: string | null }    // #RRGGBB
  seo: { title: string; description: string }                                    // max 60 / 160
  sections: SiteSection[]
}
siteContentSchema; defaultSiteContent(template: SiteTemplate, propertyName: string): SiteContent

class SitesService {
  getDraft(actor: Actor, propertyId: string): Promise<{ content: SiteContent; revision: number; publishedAt: string | null }>
  saveDraft(actor: Actor, propertyId: string, content: SiteContent, revision: number): Promise<{ revision: number }>
  publish(actor: Actor, propertyId: string): Promise<{ versionId: string; url: string }>
  unpublish(actor: Actor, propertyId: string): Promise<void>
  previewLink(actor: Actor, propertyId: string): Promise<{ url: string; expiresAt: string }>
}
interface SiteCache { purge(urls: string[]): Promise<void> }   // CloudflareSiteCache, MemorySiteCache
```

- New permission `website.edit` for owner and manager. New codes `NOT_APPROVED` 409 and `DRAFT_CHANGED` 409.
- Tables: `sites` (`property_id` unique, `draft`, `revision`, `published_version_id`), `site_versions` (`site_id`, `content`, `created_by`), `listings.slug` unique per property.
- `resolve_site_host(host text)`: definer function returning tenant ID, property ID and slug for published properties only.

| Endpoint | Permission |
|---|---|
| `GET, PUT /api/properties/:id/site` | `website.edit` |
| `POST /api/properties/:id/site/{publish,unpublish,preview-link}` | `website.edit` |
| `GET /api/public/sites/:host` | published only; content, rooms and photos, without prices |
| `GET /api/public/previews/:token` | valid token; `no-store` |

- [ ] **Step 1: Write the failing tests.**

```ts
test('content rules', () => {
  const ok = defaultSiteContent('homestay', 'Palm House')
  expect(siteContentSchema.safeParse(ok).success).toBe(true)
  const bad = (change: (c: SiteContent) => void) => {
    const c = structuredClone(ok); change(c); return siteContentSchema.safeParse(c).success
  }
  expect(bad(c => { c.sections = c.sections.filter(s => s.type !== 'rooms') })).toBe(false)
  expect(bad(c => { c.sections.reverse() })).toBe(false)                 // hero must be first
  expect(bad(c => { c.sections.push({ ...c.sections[1]! }) })).toBe(false) // repeated ID or type
  expect(bad(c => { c.theme.primary = 'red;}body{' })).toBe(false)
})
```

  API tests:
  - Publishing a `draft` or `in_review` property returns `NOT_APPROVED`. An `approved` one becomes `published`.
  - Saving a draft leaves the public site unchanged until publish.
  - Saving with an old `revision` returns `DRAFT_CHANGED` with the current revision, so two editors cannot overwrite each other.
  - A `photoId` from another property returns 422.
  - Front desk gets 403; another tenant gets 404.
  - Publishing calls `purge` with `/`, `/sitemap.xml`, `/robots.txt` and each room URL, on every active hostname.
  - A failed purge is retried by a job and does not undo the publish.
  - The public response has no key ending in `Paise` and no draft content.
  - A suspended or unpublished property returns 404. A preview link stops after 24 hours.
  - Reserved slugs are refused when a property is created or renamed.
- [ ] **Step 2: Run `pnpm --filter @easybook/contracts --filter @easybook/api test`.** Expected: FAIL.
- [ ] **Step 3: Implement.** A preview token is an HMAC of site ID and expiry using `PREVIEW_SECRET`. Each publish inserts a `site_versions` row and an audit row.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add website content and publishing`.

### Task 2: Photos

> **Replaced** by [owner photos](2026-12-28-owner-photos.md), which is built. Skip this task; owner websites use the photos and spaces from there.

**Files:**
- Create: `apps/api/src/sites/{photos.service,photo.processor}.ts`, test images in `apps/api/test/fixtures/photos/`
- Modify: `packages/db/migrations/0003_sites.sql`, `apps/api/src/sites/sites.controller.ts`, `apps/api/src/worker.ts`
- Test: `apps/api/test/photos.test.ts`

**Interfaces:**
- Produces:

```ts
interface Photo { id: string; propertyId: string; listingId: string | null; alt: string; position: number
  status: 'uploading' | 'processing' | 'ready' | 'failed'; width: number; height: number
  sources: { width: number; avif: string; webp: string }[] }
class PhotosService {
  startUpload(actor, propertyId, i: { listingId?: string; contentType: string; bytes: number }): Promise<{ photoId: string; uploadUrl: string }>
  finishUpload(actor, photoId: string): Promise<Photo>     // queues 'photo.process'
  update(actor, photoId, i: { alt?: string; position?: number }): Promise<Photo>
  remove(actor, photoId): Promise<void>
}
interface ObjectStore { signUpload(key: string): Promise<string>; get(key: string): Promise<Buffer>
  put(key: string, body: Buffer, contentType: string): Promise<void>; delete(keys: string[]): Promise<void> }
```

- Endpoints: `POST /api/properties/:id/photos`, `POST /api/photos/:id/finish`, `PATCH, DELETE /api/photos/:id`, all `website.edit`.

- [ ] **Step 1: Write the failing tests.**
  - A JPEG 3000 px wide produces AVIF and WebP at 400, 800, 1200 and 1920. A 900 px photo is never enlarged.
  - Output has no EXIF or GPS data, and a sideways phone photo comes out upright.
  - HEIC works or fails with "Please upload a JPG, PNG or WebP photo"; it never stays in `processing`.
  - A text file renamed `.jpg` becomes `failed`.
  - Over 15 MB, over 50 megapixels, or a 101st photo on one property is refused.
  - Deleting a photo used on the published site returns 409 and names the section.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement** with `sharp`, two photos at a time to protect server memory. The original is stored privately; resized files are public with a one-year cache and a content hash in their name. If the packaged `sharp` cannot read HEIC, the console converts it in the browser before upload.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add photo upload and resizing`.

### Task 3: Web app, hostnames and section renderer

**Files:**
- Create: `apps/web/**` base, `packages/ui/**`, `packages/domain/src/theme.ts`, `apps/web/components/sections/*.tsx`, `apps/web/app/s/[host]/**`
- Test: `packages/domain/test/theme.test.ts`, `apps/web/test/proxy.test.ts`, `apps/web/e2e/site.spec.ts`

**Interfaces:**
- Consumes: `GET /api/public/sites/:host`, `GET /api/public/previews/:token`
- Produces:

```ts
themeColors(primary: string): { primary: string; onPrimary: '#FFFFFF' | '#111111'; link: string }
routeHost(host: string, path: string, siteDomain: string): { kind: 'marketing' | 'site' | 'notFound'; rewrite?: string }
<SiteRenderer site={PublicSite} preview={boolean} />
```

- [ ] **Step 1: Write the failing tests.**
  - `themeColors('#FFF3B0')` gives `onPrimary` `#111111` and a darkened `link`. For 200 seeded colours, both pairs reach 4.5:1.
  - `routeHost`: `easybook.test` and `www.easybook.test` → marketing; `palm.easybook.test` and `palmhouse.in` → `/s/{host}{path}`; `/b/...` and `/preview/...` on any host → served without a rewrite; a visitor's direct request for `/s/...` → notFound. Ports and uppercase letters are handled.
  - Browser tests at 375 px and 1280 px, for each template: sections appear in the saved order; one `h1`; every image has alt text and fixed dimensions; no sideways scrolling; keyboard can open and close the gallery.
  - Owner text `<script>alert(1)</script>` appears as text.
  - With reduced motion, no element animates.
  - Structured data is valid `LodgingBusiness` or `Hotel`. The sitemap lists home and each room. Preview pages carry `noindex`.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.** Use the `frontend-design` skill for the three templates; each needs its own layout, not only different colours. Published pages send `Cloudflare-CDN-Cache-Control: public, max-age=86400` and tell browsers to revalidate. Unknown hosts get a plain 404 page that is not cached.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add website templates and hostname routing`.

### Task 4: Live prices and missed demand

**Files:**
- Create: `apps/web/components/booking/{date-guest-picker,live-price,price-calendar}.tsx`, `apps/web/app/s/[host]/rooms/[slug]/page.tsx`, `apps/api/src/sites/demand.service.ts`
- Modify: `apps/api/src/bookings/public.controller.ts`, `packages/db/migrations/0003_sites.sql`
- Test: `apps/api/test/demand.test.ts`, `apps/api/test/price-calendar.test.ts`, `apps/web/e2e/search.spec.ts`

**Interfaces:**
- Consumes: `AvailabilityService.search`, `InventoryRepo.load`
- Produces:
  - `GET /api/public/properties/:slug/calendar?listingId&month=YYYY-MM` → `{ night, available, fromPaise }[]`, `no-store`
  - `GET /api/public/properties/:slug/from-prices` → `{ listingId, fromPaise }[]`, the lowest base, weekend or date price in the next 60 days, `no-store`
  - Already built for the stays pages, so reuse it: `DemandService.record(slug, dates, rooms, visitor)` in `apps/api/src/stays/demand.service.ts`. Pass adults plus children as `guests`.
  - Already built in `0009_demand_misses.sql`: `demand_misses`, unique `(property_id, searched_on, check_in, check_out, guests, reason)` plus `count`
  - Search values in the URL: `in`, `out`, `adults`, `children`, `rooms`

- [ ] **Step 1: Write the failing tests.**
  - A search with no free room adds one miss. The same visitor repeating it that day adds nothing; another visitor raises `count`. A search with a free room adds none.
  - The table has no IP, phone, name or session column. A failed write never breaks the search.
  - The calendar matches `AvailabilityService.search` for each single night in a seeded month. It covers at most 500 days ahead.
  - Browser: picking dates updates the URL and the total without a reload. Back restores the previous search.
  - "From" and calendar prices show "+ taxes". With dates chosen, the full total with tax shows.
  - Page HTML contains no `₹` before scripts run.
  - An invalid URL such as `?in=2020-01-01&out=x` shows an empty picker, not an error.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.** Use TanStack Query and refetch when `inventory.changed` arrives from `GET /api/public/properties/:slug/events`. If streaming fails, refetch every 15 seconds.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add live prices and missed demand records`.

### Task 5: Booking flow and guest booking page

**Files:**
- Create: `apps/web/app/s/[host]/book/page.tsx`, `apps/web/app/b/[token]/page.tsx`, `apps/web/components/booking/{booking-form,payment-panel}.tsx`
- Test: `apps/web/e2e/booking.spec.ts`

**Interfaces:**
- Consumes: `POST /api/public/properties/:slug/bookings`, `GET /api/public/bookings/:token`, its `/cancel` and `/events`
- Produces:
  - `<PaymentPanel booking={PublicBooking} />`, whose contents Part 4 replaces
  - Prefilled booking link: `/book?room={listingSlug}&in=&out=&adults=&children=&rooms=`, used by Part 8
  - Guest booking page `/b/{accessToken}` on every hostname, sent with `no-store`, `noindex` and `Referrer-Policy: no-referrer`

- [ ] **Step 1: Write the failing browser tests.**
  - Instant: choose dates → details → held booking with a countdown, on one page without a reload.
  - Request property: ends with "Request sent" and the owner's reply time.
  - Double tap, or a retry after a dropped connection, makes one booking.
  - Refresh and Back keep the typed details. They are stored only in this tab and cleared after booking.
  - The owner publishes new content and a new price during step 1: details remain, and the new total is shown before the guest continues.
  - `ROOM_UNAVAILABLE` shows other free rooms for those dates, then the nearest free dates.
  - Indian numbers work with and without `+91`; foreign numbers work with a country code.
  - WhatsApp agreement is not ticked in advance.
  - Cancelling shows the refund before asking to confirm.
  - When the hold ends, the page changes to "Hold ended" and offers to search again.
- [ ] **Step 2: Run `pnpm --filter @easybook/web e2e`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Create one idempotency key per form and keep it until success or a change of details.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add guest booking flow`.

### Task 6: Website editor in the console

**Files:**
- Create: `apps/console/app/app/website/**`
- Test: `apps/console/e2e/website.spec.ts`

**Interfaces:**
- Consumes: Tasks 1 and 2; `SiteRenderer`; Part 2's console shell
- Produces: nothing for later parts

- [ ] **Step 1: Write the failing browser tests.**
  - Pick a template, change logo, colour, fonts, text and photos, reorder sections by dragging and by keyboard, then publish. The public page shows the changes.
  - Changing template keeps text and photos.
  - Edits save by themselves and show "Saved". After `DRAFT_CHANGED`, the editor offers "Load latest" and keeps the unsaved text available to copy.
  - Preview switches between phone and desktop width and matches the published page.
  - Before approval, Publish is replaced by "Send for approval" and the remaining steps.
  - Closing the tab with unsaved changes warns the owner.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement** with shadcn/ui forms on the left and the live preview on the right; tabs replace the split on phones. "Send for approval" links to `/app/approval`, which Part 6 builds.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add website editor`.

### Task 7: Owners' own domains

**Files:**
- Create: `apps/api/src/sites/domains.service.ts`, `apps/console/app/app/website/domain/page.tsx`
- Modify: `packages/db/migrations/0003_sites.sql`, `apps/api/src/worker.ts`
- Test: `apps/api/test/domains.test.ts`

**Interfaces:**
- Produces:

```ts
type DomainStatus = 'waiting_for_dns' | 'active' | 'broken'
class DomainsService {
  add(actor: Actor, propertyId: string, hostname: string): Promise<{ id: string; status: DomainStatus; cname: { name: string; target: string } }>
  check(domainId: string): Promise<DomainStatus>
  remove(actor: Actor, domainId: string): Promise<void>
}
interface CustomHostnames { create(host: string): Promise<{ id: string }>; status(id: string): Promise<'pending' | 'active' | 'failed'>; delete(id: string): Promise<void> }
```

- [ ] **Step 1: Write the failing tests.**
  - Adding returns the CNAME details. The domain serves the website only after it becomes `active`.
  - A hostname already used by any tenant is refused without saying whose it is. `SITE_DOMAIN`, its subdomains, IP addresses and `localhost` are refused.
  - An active domain that fails 3 checks in a row becomes `broken`; the owner is told and the EasyBook address still works.
  - Removing a domain deletes it at Cloudflare and purges its pages.
  - Only the owner can add or remove a domain.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.** Check waiting domains every 5 minutes for 72 hours and active ones daily. When a domain is active, the EasyBook address redirects to it, except `/b/` links; if it breaks, the redirect stops.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add custom domains`.

### Task 8: EasyBook landing page

**Files:**
- Create: `apps/web/app/(marketing)/**`, `apps/web/components/marketing/*.tsx`, `packages/domain/src/commission.ts`
- Test: `packages/domain/test/commission.test.ts`, `apps/web/e2e/landing.spec.ts`

**Interfaces:**
- Consumes: `GET /api/public/plans` → `{ name, monthlyPaise, yearlyPaise, roomLimit }[]`. Part 6 builds it; a 404 or empty list means no prices are shown.
- Produces: `yearlyCommissionPaise(monthlyBookingsPaise: number, commissionBps: number): number`

Page order and starting copy, for client approval:

| Section | Copy or content |
|---|---|
| Hero | "Your rooms. Your guests. No commission." / "EasyBook gives your hotel or homestay its own booking website and the tools to run it." / [Start 14-day free trial] [See an example website] |
| Product | Real screenshot of the calendar and a booking website, from seeded demo data |
| How it works | "Add your rooms" → "Publish your website" → "Take bookings, paid straight to you" |
| Websites | Hotel, Resort and Homestay templates, each opening a live demo |
| Run your property | Calendar, walk-ins, check-in, housekeeping, team, reports |
| WhatsApp | Shown only when `FEATURE_WHATSAPP=true` |
| Calculator | "What do you pay in commission?" with monthly booking value and commission rate, both empty at first |
| Plans | From admin, or "Try everything free for 14 days" |
| Questions | Do you take commission? Who receives guest payments? Can I use my own domain? Do I need a computer? What happens after the trial? |
| Footer | Sign up, log in, privacy, terms, contact |

- [ ] **Step 1: Write the failing tests.**
  - `yearlyCommissionPaise(20000000, 1500)` is `36000000`; zero gives 0; a negative amount or a rate above 10000 throws.
  - Sign-up buttons lead to the console sign-up page on phone and desktop.
  - With no plans, no price appears. With two plans, both appear and yearly can be chosen.
  - With `FEATURE_WHATSAPP` unset, the page does not mention WhatsApp.
  - No analytics or cookie loads before consent.
  - An accessibility scan with axe finds no serious problem.
  - `privacy` and `terms` load from `apps/web/content/*.mdx`. A production build fails if either still contains `DRAFT`.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement** using the `frontend-design` skill with the palette and fonts above. The headline and image are visible without waiting for scripts.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add EasyBook landing page`.

### Task 9: Speed checks and deployment

**Files:**
- Create: `apps/web/Dockerfile`, `apps/web/lighthouserc.json`
- Modify: `.github/workflows/ci.yml`, `.env.example`, `README.md`

- [ ] **Step 1: Add Lighthouse CI** for the landing page, one site home and one room page on a mobile profile. Fail when main content takes over 2.5 seconds, layout shift exceeds 0.1, accessibility scores under 95, or JavaScript exceeds 170 kB. Its simulated network is slower than normal 4G; Part 7 checks the 2-second target with real visits.
- [ ] **Step 2: Run it.** Expected: PASS on all three pages. Fix the page, not the limit, if it fails.
- [ ] **Step 3: Build the image and deploy to the Coolify test environment** built in Part 2. Add `SITE_DOMAIN`, `PREVIEW_SECRET`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ZONE_ID` and `FEATURE_WHATSAPP` to `.env.example`, without values.
- [ ] **Step 4: Check the test environment.** The second request for a page shows `cf-cache-status: HIT`; publishing changes the page within 10 seconds; `/api/*` and `/b/*` are never `HIT`.
- [ ] **Step 5: Commit** `feat: add web speed checks and deployment`.

---

## Finished when

- An approved property's owner edits and publishes without help, and a guest can hold a room on a phone.
- No cached page contains a price or personal data.
- Lighthouse limits pass for all three pages.
- An unapproved or suspended property is not visible on any hostname.
