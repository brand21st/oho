# Guest Reviews Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Guests who really stayed can review a property, and new guests see those reviews and the owner's replies on its website.

**Architecture:** A `reviews` API module ties each review to one checked-out booking. A review becomes visible by time (48 hours), calculated when read, so a late job cannot hide or leak it. The website renderer adds reviews itself; owners cannot remove the section.

**Tech Stack:** Same as Parts 1, 3, 5 and 6. No new libraries.

**Spec:** `docs/superpowers/specs/2026-12-26-easybook-additions-design.md`, section B. Part order: `docs/superpowers/plans/2026-12-26-stage-1-roadmap.md`.

**Needs:** Parts 3, 5 and 6. A legal adviser confirms the review rules and privacy wording before launch of this part, including India's guidance on online reviews.

## Global Constraints

- Part 1's Global Constraints apply. New error codes and permissions are added in the task that names them.
- 1 to 5 whole stars; optional comment up to 1,000 characters; owner reply up to 1,000 characters. Plain text only.
- One review per booking, only from `checked_out`, within 60 days of check-out.
- Every review appears 48 hours after it is written, whatever its rating. No setting changes this.
- Only EasyBook admin removes a review, for `abuse`, `false_claim` or `private_details`. Owners can reply and report.
- Public data is: stars, comment, first name, month of stay, reply. Never a booking ID, reference, phone or full name.

## Review Focus

1. **Guest opens the link again or taps Send twice:** sees their own review, with no duplicate (Task 1).
2. **Guest writes "Mr" or a full name on the booking:** only a sensible first name is shown, or "Guest" (Task 1).
3. **Owner cancels or edits a finished booking after a bad review:** the review stays (Task 1).
4. **Review becomes visible while the page is cached:** the page updates without the owner publishing (Task 2).
5. **Guest regrets a review or wrote a phone number in it:** they can delete it (Task 1).

## Decisions made in this plan

- The link is `/b/{token}/review`, using the existing private booking page.
- The request is sent once, at 11:00 IST the day after check-out. No reminders and no reward for reviewing.
- Guests can edit until the review appears, and delete it at any time. After deleting, they cannot write another for that booking.
- The average has one decimal and counts only visible reviews.
- No star rating markup is sent to search engines, because search engines restrict ratings a business publishes about itself.

## File Structure

```
packages/contracts/src/reviews.ts
packages/domain/src/reviews.ts
packages/db/migrations/0009_reviews.sql
apps/api/src/reviews/   reviews.service.ts  reviews.controller.ts  public-reviews.controller.ts
                        review-jobs.ts  review-reports.service.ts
apps/web/app/b/[token]/review/page.tsx
apps/web/components/reviews/   rating-summary.tsx  review-list.tsx
apps/console/app/app/reviews/   apps/console/app/admin/reviews/
```

---

### Task 1: Writing a review

**Files:**
- Create: `packages/contracts/src/reviews.ts`, `packages/domain/src/reviews.ts`, `packages/db/migrations/0009_reviews.sql`, `apps/api/src/reviews/{reviews.service,public-reviews.controller}.ts`, `apps/web/app/b/[token]/review/page.tsx`
- Test: `packages/domain/test/reviews.test.ts`, `apps/api/test/reviews.test.ts`, `apps/web/e2e/review.spec.ts`

**Interfaces:**
- Consumes: `resolve_booking_token`, `withTenant`, `Clock`
- Produces:

```ts
reviewWindow(i: { status: BookingStatus; checkedOutAt: Date | null; now: Date }): 'open' | 'not_yet' | 'closed'
publicFirstName(name: string): string
averageRating(ratings: number[]): number | null
type ReviewState = 'waiting' | 'visible' | 'removed' | 'deleted'
interface OwnReview { rating: number; comment: string | null; visibleAt: string; state: ReviewState; canEdit: boolean }
class ReviewsService {
  own(token: string): Promise<{ window: 'open' | 'not_yet' | 'closed'; propertyName: string; review: OwnReview | null }>
  save(token: string, i: { rating: number; comment: string | null }): Promise<OwnReview>
  deleteOwn(token: string): Promise<void>
}
```

- Table `reviews`: `property_id`, `booking_id` unique, `rating` with a 1 to 5 check, `comment`, `first_name`, `stay_month`, `submitted_at`, `visible_at`, `removed_at`, `removed_reason`, `deleted_at`. Deleting clears `comment` and `first_name`.
- Endpoints: `GET, PUT, DELETE /api/public/bookings/:token/review`. New code `REVIEW_CLOSED` 409.

- [ ] **Step 1: Write the failing tests.**

```ts
expect(publicFirstName('Asha Kumar')).toBe('Asha')
expect(publicFirstName('Mr. Ravi Menon')).toBe('Ravi')
expect(publicFirstName('A K Nair')).toBe('Guest')        // initials only before the surname
expect(publicFirstName('98470')).toBe('Guest')
expect(averageRating([5, 4, 4])).toBe(4.3)
expect(averageRating([])).toBeNull()
```

  - Every booking status except `checked_out` is refused, including `cancelled` and `no_show`. Day 60 is accepted and day 61 refused.
  - 10 simultaneous saves make one review.
  - Editing at 47 hours keeps the first `visible_at`; editing after 48 hours returns `REVIEW_CLOSED`.
  - Ratings 0, 6 and 4.5, and 1,001 characters, return 422.
  - A deleted review leaves no text in the database and cannot be written again.
  - Changing the guest's name or the booking later leaves the review unchanged.
  - Browser: the form works with keyboard and screen reader, and says "Your first name and month of stay will be shown publicly. Please leave out phone numbers and private details."
- [ ] **Step 2: Run `pnpm --filter @easybook/domain --filter @easybook/api test`.** Expected: FAIL.
- [ ] **Step 3: Implement.** `publicFirstName` removes titles (Mr, Mrs, Ms, Miss, Dr, Shri, Smt), then uses the first word if it has at least 2 letters and no digits.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: let guests write verified reviews`.

### Task 2: Reviews on the website

**Files:**
- Create: `apps/web/components/reviews/{rating-summary,review-list}.tsx`, `apps/api/src/reviews/review-jobs.ts`
- Modify: `apps/api/src/reviews/public-reviews.controller.ts`, `apps/web/app/s/[host]/page.tsx`, room page, `apps/api/src/worker.ts`
- Test: `apps/api/test/public-reviews.test.ts`, `apps/web/e2e/reviews.spec.ts`

**Interfaces:**
- Consumes: `SiteCache.purge`
- Produces:

```ts
interface PublicReview { id: string; rating: number; comment: string | null; firstName: string; stayMonth: string; reply: { body: string; month: string } | null }
interface ReviewSummary { average: number; count: number }
```

- Endpoint `GET /api/public/properties/:slug/reviews?cursor` returns `{ summary: ReviewSummary | null, items: PublicReview[], nextCursor }`, 10 at a time, newest first.

- [ ] **Step 1: Write the failing tests.**
  - One minute before 48 hours, a review is absent from list, average and count, for both 1-star and 5-star reviews. At 48 hours it is in all three.
  - The site's pages are purged within 1 minute of a review becoming visible, being removed or deleted.
  - The home page shows "4.6 from 23 verified stays" below the hero and three reviews after the rooms section. With one review: "5.0 from 1 verified stay". With none, neither appears and no space is left.
  - The website editor has no control to hide or reorder reviews.
  - The response has only the public fields. `<b>x</b>` appears as text.
  - Unpublished and suspended properties return 404.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.** Summary and first three reviews are in the cached HTML; "Show more" loads the rest.
- [ ] **Step 4: Run the tests, then the Part 3 Lighthouse check.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: show verified reviews on property websites`.

### Task 3: Request, owner replies and reports

**Files:**
- Create: `apps/api/src/reviews/reviews.controller.ts`, `apps/console/app/app/reviews/page.tsx`
- Modify: `apps/api/src/reviews/review-jobs.ts`, `apps/api/src/messaging/templates.ts`, `docs/whatsapp-templates.md`, `0009_reviews.sql`
- Test: `apps/api/test/review-requests.test.ts`, `apps/api/test/review-replies.test.ts`, `apps/console/e2e/reviews.spec.ts`

**Interfaces:**
- Consumes: `MessagingService.queue` with `review_request` and `owner_alert`; `OutboxService.on`
- Produces, with new permission `review.reply` for owner and manager:

| Endpoint | Purpose |
|---|---|
| `GET /api/properties/:id/reviews?state&cursor` | Includes waiting reviews and when they appear |
| `PUT, DELETE /api/reviews/:id/reply` | One public reply |
| `POST /api/reviews/:id/report` | `reason`, `details` 10 to 500 characters; one open report per review |

- [ ] **Step 1: Write the failing tests.**
  - Check-out queues one request for 11:00 IST the next day. No consent, or a review already written, means no message.
  - Check-out handled twice sends one request.
  - A new review alerts the owner once, with stars and time of publication.
  - A reply written during the 48 hours appears together with the review.
  - The owner cannot change rating, comment or `visible_at` through any endpoint. Reporting does not delay or hide the review.
  - Front desk can read but not reply. A manager without access to that property gets 404.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.** Add this template wording for approval: "Hi {{1}}, thank you for staying at {{2}}. How was your stay? Your review helps other guests." with a "Write a review" button.
- [ ] **Step 4: Submit the template to Meta.** If Meta classes it as marketing, stop and give the client the cost and consent rules before turning it on.
- [ ] **Step 5: Run the tests.** Expected: PASS.
- [ ] **Step 6: Commit** `feat: add review requests and owner replies`.

### Task 4: Admin decisions

**Files:**
- Create: `apps/api/src/reviews/review-reports.service.ts`, `apps/console/app/admin/reviews/page.tsx`
- Modify: `0009_reviews.sql`
- Test: `apps/api/test/review-reports.test.ts`

**Interfaces:**
- Consumes: `AdminOnly`, `AdminDb`, `adminAudit`, `Page`
- Produces: `ReviewReportsService.list(admin, { cursor? }): Promise<Page<ReportedReview>>`; `decide(admin, reportId, i: { action: 'keep' | 'remove'; reason?: 'abuse' | 'false_claim' | 'private_details'; note: string }): Promise<void>`; `ReportedReview = { reportId: string; review: PublicReview; state: ReviewState; propertyName: string; ownerReason: string; ownerDetails: string; reportedAt: string }`

- [ ] **Step 1: Write the failing tests.**
  - Removing needs one of the three reasons and a note. It takes the review out of list, average and count.
  - Keeping it closes the report; the owner sees the decision. The same review can be reported again only with a different reason.
  - Two admins deciding together: one succeeds, the other gets 409.
  - Each decision is in the admin audit log. The guest sees "Removed by EasyBook" with the reason on their review page.
  - Admin can restore a removed review.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.** Add `SELECT` policies on `reviews` and `review_reports` for `easybook_admin`.
- [ ] **Step 4: Run `pnpm lint`, `pnpm typecheck` and `pnpm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add review reports for admin`.

---

## Finished when

- A test guest checks out, gets the message, writes a review, and it appears on the website after 48 hours with the owner's reply.
- No owner action can delay, hide, change or remove a review.
- Reviews from cancelled, no-show or unfinished stays are impossible through any endpoint.
