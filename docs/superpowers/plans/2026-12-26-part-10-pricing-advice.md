# Pricing Advice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Owners see clear price and minimum-stay suggestions with reasons, and apply them with one tap.

**Architecture:** A pure function in `packages/domain` calculates every suggestion from daily room counts. A nightly job saves the best ones. AI may only reword the reason, and its text is thrown away if it contains a number that the rules did not produce.

**Tech Stack:** NestJS 12, BullMQ 6, `@anthropic-ai/sdk` 1.25 for wording only, Next.js 16 with shadcn/ui

**Spec:** `docs/superpowers/specs/2026-12-26-easybook-additions-design.md`, section C. Part order: `docs/superpowers/plans/2026-12-26-stage-1-roadmap.md`.

**Needs:** Parts 1, 2, 3 and 6; Part 5 for the weekly message. **Task 1 is built with Part 7, before launch,** because past booking pace cannot be recovered later.

## Global Constraints

- Part 1's Global Constraints apply. New error codes and permissions are added in the task that names them.
- AI never produces a price, percentage, date or decision. Everything works with AI turned off.
- Nothing changes a price or minimum stay until an owner or manager taps Apply. Existing bookings keep their price.
- A suggestion stays within the owner's lowest and highest price, and within 15% of the normal price.
- Without a lowest and highest price for a room type, there are no suggestions for it.
- No guest name, phone, ID or booking reference reaches AI. It receives room type names and counts only.
- No screen or message promises more revenue.
- If a price would qualify as "Tonight's offer" on the stays page, the owner is told before applying it. The notice is fixed text, never written by AI.

## Review Focus

1. **Owner applies a suggestion every day:** the price does not creep past 15% of normal (Task 2).
2. **Bookings are cancelled after a price rise:** EasyBook suggests going back to the normal price (Task 2).
3. **Another booking arrives, or the price changes, before Apply is tapped:** the old suggestion is refused and refreshed (Task 4).
4. **One-room homestay:** no "filling fast" advice from a single booking (Task 2).
5. **Owner set a special price for a festival themselves:** that price counts as normal and is never silently replaced (Task 2).
6. **A price cut becomes a public offer:** the owner sees this before tapping Apply, also when typing their own price (Task 4).

## The rules

"Normal price" is the owner's own date price if they set one, otherwise the weekend or base price. Prices written by a suggestion are not normal prices. "Usual" is the median rooms sold with the same days left, over the last 8 nights of the same weekday; it is unknown with fewer than 4.

| Rule | When | Change |
|---|---|---|
| `fast_pace` | Sold is above usual by at least 1 room and at least 20% of rooms | +7% |
| `nearly_full` | At least 3 rooms, 80% or more sold but not full, 3 or more days left | +5% |
| `holiday` | Holiday, 7 to 90 days left | +5% |
| `missed_searches` | In 14 days, `demand_misses` with reason `sold_out` and a stay covering that night have a total `count` of 3 or more | +3% |
| `slow_pace` | Sold is below usual by at least 1 room and at least 20% of rooms, 21 days or fewer left | -7% |
| `late_empty` | 25% or less sold, 7 days or fewer left, not a holiday | -8% |

1. No free room, no limits, or the night is today or past: no suggestion.
2. If raising and lowering rules both apply: no suggestion.
3. Add the changes, but never beyond +15% or -15% of the normal price.
4. Round to the nearest ₹50, half up. If rounding passes 15%, move ₹50 back towards the normal price. Then keep within the owner's limits. If that turns a rise into a cut below the normal price, or a cut into a rise, there is no suggestion.
5. If no rule applies and the current price came from a suggestion, suggest the normal price with reason `back_to_normal`.
6. If the result equals the current price, no suggestion.

**Minimum stay:** when 21 days or fewer are left and the longest free run of nights in any single room around that night is shorter than the minimum stay, suggest that shorter length with reason `short_gap`. For example, two free nights between bookings with a 3-night minimum suggests 2.

These percentages are starting values in one file. The client reviews them after 3 months of saved results.

## File Structure

```
packages/contracts/src/advice.ts
packages/domain/src/     pricing-advice.ts  min-stay-advice.ts  advice-reasons.ts
packages/db/migrations/  0007a_occupancy_snapshots.sql  0010_advice.sql
apps/api/src/advice/     snapshots.job.ts  advice.service.ts  advice.controller.ts
                         advice.job.ts  reason-writer.ts  outcomes.job.ts
apps/console/app/app/advice/   apps/console/app/admin/holidays/
```

---

### Task 1: Daily room counts (built with Part 7)

**Files:**
- Create: `packages/db/migrations/0007a_occupancy_snapshots.sql`, `apps/api/src/advice/snapshots.job.ts`
- Modify: `apps/api/src/worker.ts`
- Test: `apps/api/test/snapshots.test.ts`

**Interfaces:**
- Consumes: `InventoryRepo.load`, `Clock`
- Produces: table `occupancy_snapshots` (`listing_id`, `night`, `days_left`, `sold`, `capacity`, unique `(listing_id, night, days_left)`); `takeSnapshots(propertyId: string, today: LocalDate): Promise<void>`

- [ ] **Step 1: Write the failing tests.**
  - An 8-room listing with 3 confirmed bookings and 1 room under repair gives `sold` 3, `capacity` 7. Holds and requests do not count as sold.
  - A whole-home listing gives capacity 1, and `sold` 1 when any of its rooms is booked.
  - Running twice on a day changes nothing. A missed day leaves a gap and is not guessed.
  - It covers tonight to 90 nights ahead and stores no booking ID or guest data.
  - Snapshots over 400 days old are deleted.
- [ ] **Step 2: Run `pnpm --filter @easybook/api test`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Run daily at 02:00 IST, one property at a time.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: record daily room counts`.

### Task 2: Suggestion rules

**Files:**
- Create: `packages/domain/src/{pricing-advice,min-stay-advice}.ts`
- Test: `packages/domain/test/pricing-advice.test.ts`, `packages/domain/test/min-stay-advice.test.ts`

**Interfaces:**
- Produces:

```ts
type AdviceReason = 'fast_pace' | 'nearly_full' | 'holiday' | 'missed_searches' | 'slow_pace' | 'late_empty' | 'back_to_normal' | 'short_gap'
interface PriceAdviceInput { daysLeft: number; capacity: number; sold: number; usualSold: number | null
  normalPaise: number; currentPaise: number; currentFromAdvice: boolean
  minPaise: number | null; maxPaise: number | null; holiday: boolean; missedSearches: number }
interface PriceAdvice { suggestedPaise: number; reasons: AdviceReason[] }
suggestPrice(i: PriceAdviceInput): PriceAdvice | null
usualSold(sameWeekday: number[]): number | null
suggestMinNights(i: { daysLeft: number; minNights: number; longestFreeRun: number }): number | null
```

- [ ] **Step 1: Write the failing tests.** Start from normal and current ₹2,500, limits ₹1,500 to ₹4,000, capacity 8, no holiday, no missed searches.

| Change to the start values | Expected |
|---|---|
| 14 days left, sold 7, usual 4 | 280000; `fast_pace`, `nearly_full` |
| The same, highest price ₹2,750 | 275000 |
| The same, holiday and 3 missed searches | 285000 |
| 6 days left, sold 1, usual 5 | 215000; `slow_pace`, `late_empty` |
| 30 days left, sold 2, usual unknown, holiday | 265000; `holiday` |
| 6 days left, sold 1, usual 5, 3 missed searches | null, because rules disagree |
| 14 days left, sold 8 | null |
| Lowest price not set | null |
| 14 days left, sold 4, usual 4, current 280000 from a suggestion | 250000; `back_to_normal` |
| 14 days left, sold 7, usual 4, current 280000 from a suggestion | null, already applied |
| 14 days left, sold 7, usual 4, highest price ₹2,400 | null, because a rise would become a cut |
| Capacity 1, sold 0, usual 0, 14 days left | null |
| Normal ₹300, holiday, limits ₹200 to ₹400, 30 days left, sold 2 | null, rounds back to ₹300 |

  - `usualSold([4, 4, 5])` is null; `usualSold([2, 4, 4, 9])` is 4.
  - `suggestMinNights({ daysLeft: 10, minNights: 3, longestFreeRun: 2 })` is 2; with run 0, run 3 or 22 days left it is null.
  - 500 seeded random inputs: every result is a multiple of 5000 paise or equals an owner's limit, stays within the limits and within 15% of normal, and feeding it back as the current price gives null.
- [ ] **Step 2: Run `pnpm --filter @easybook/domain test`.** Expected: FAIL.
- [ ] **Step 3: Implement** the rules above. If the owner's limits do not overlap the 15% range, return null.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: add pricing advice rules`.

### Task 3: Limits, holidays and nightly suggestions

**Files:**
- Create: `packages/contracts/src/advice.ts`, `packages/db/migrations/0010_advice.sql`, `apps/api/src/advice/{advice.service,advice.job}.ts`, `apps/console/app/admin/holidays/page.tsx`
- Modify: `packages/domain/src/pricing.ts`, `apps/api/src/properties/properties.service.ts`, console Rooms & prices page
- Test: `packages/domain/test/pricing.test.ts`, `apps/api/test/advice.test.ts`

**Interfaces:**
- Consumes: Tasks 1 and 2, `demand_misses`, `InventoryRepo.load`
- Produces:

```ts
interface Suggestion { id: string; listingId: string; listingName: string; night: LocalDate; kind: 'price' | 'min_nights'
  current: number; suggested: number; reasons: AdviceReason[]; text: string
  facts: { sold: number; capacity: number; usualSold: number | null; daysLeft: number; missedSearches: number; holidayName: string | null } }
class AdviceService { generate(propertyId: string, today: LocalDate): Promise<number>
  list(actor: Actor, propertyId: string): Promise<{ suggestions: Suggestion[]; needsLimits: string[] }> }
```

- `RatePlan` gains `minNightOverrides: Record<LocalDate, number>`; the check-in night decides the minimum.
- Tables and columns: `rate_plans.min_price_paise`, `max_price_paise`; `rate_overrides.min_nights`, `rate_overrides.source` (`owner` or `advice`) and `normal_paise`, with `amount_paise` now optional; `properties.state_code`; platform table `holidays` (`date`, `name`, `state_codes`, empty for all India); `advice` (suggestion fields, `status` open/applied/ignored/expired, `decided_by`, `applied_value`, `outcome`).

- [ ] **Step 1: Write the failing tests.**
  - Existing Part 1 price tests still pass. A minimum of 3 with a 2-night override on 8 January accepts a 2-night stay from 8 January and refuses one from 9 January.
  - The lowest price must be positive and not above the highest.
  - At most 5 open suggestions per property, ordered by price change multiplied by free rooms. Yesterday's undecided ones become `expired`.
  - An ignored night and reason is not suggested again for 7 days.
  - A state holiday affects only properties in that state. A property without a state uses national holidays only.
  - One property failing does not stop the others.
  - Front desk and housekeeping cannot read suggestions; other tenants get 404.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.** Run at 05:00 IST after the snapshots. Admin enters holidays each year and is reminded in November.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: create nightly pricing suggestions`.

### Task 4: Suggestion screen, Apply and results

**Files:**
- Create: `apps/api/src/advice/{advice.controller,outcomes.job}.ts`, `apps/console/app/app/advice/page.tsx`
- Modify: console Today page, calendar page
- Test: `apps/api/test/advice-apply.test.ts`, `apps/console/e2e/advice.spec.ts`

**Interfaces:**
- Produces, using the existing `rates.edit` permission:

| Endpoint | Body |
|---|---|
| `GET /api/properties/:id/advice` | |
| `POST /api/advice/:id/apply` | `expectedCurrent`, optional `value` for "Change price" |
| `POST /api/advice/:id/ignore` | |
| `POST /api/advice/:id/undo` | Within 24 hours, while the price is unchanged |

- `AdviceService.list` now returns `SuggestionView[]`, and outdated suggestions use it too:

```ts
interface SuggestionView extends Suggestion { offerAtOrBelowPaise: number | null }   // null for min_nights
offerThresholdPaise(usualPaise: number): number   // packages/domain: 95% of usual, rounded down
```

- "Usual" here is the weekend or base price, as in `listing_offer` in `0005_offers_trending.sql`, not the "normal price" of the rules above. Keep the two in step.
- New code `ADVICE_OUTDATED` 409, with a fresh suggestion or null in `details`.

- [ ] **Step 1: Write the failing tests.**
  - Apply changes only that night and listing, leaves existing bookings and holds at their price, and writes an audit row.
  - Changed price, limits, or rooms sold since the suggestion returns `ADVICE_OUTDATED` and changes nothing.
  - Two people applying together change the price once.
  - "Change price" may go outside the suggestion. That price is saved as the owner's own, so it becomes the normal price.
  - Offer notice: with a usual price of ₹2,500, a new price of ₹2,300 or ₹2,375 shows "On 9 January this may also appear as Tonight's offer." above Apply; ₹2,400 does not. With "Change price" it appears or disappears as the owner types, and screen readers announce it.
  - An owner's date price of ₹3,000 cut to ₹2,800 shows no notice when the usual price is ₹2,500.
  - For the same prices, `offerThresholdPaise` and the database function `listing_offer` agree, including one paise either side of the limit.
  - Undo restores the earlier price or removes the date price.
  - After the night passes, the result shows "You applied ₹2,800. 8 of 8 rooms were booked." It never says how much was gained.
  - Today shows up to 3 suggestions, and nothing at all when there are none. Missing limits show "Set your lowest and highest price to get suggestions".
  - Works on a 375 px screen and with a keyboard.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.** Apply takes the property lock and calculates the suggestion again before saving.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: let owners apply pricing advice`.

### Task 5: Plain reasons and weekly message

**Files:**
- Create: `packages/domain/src/advice-reasons.ts`, `apps/api/src/advice/reason-writer.ts`
- Modify: `apps/api/src/advice/advice.job.ts`, `apps/api/src/messaging/templates.ts`, `docs/whatsapp-templates.md`, console Settings page
- Test: `packages/domain/test/advice-reasons.test.ts`, `apps/api/test/reason-writer.test.ts`, `apps/api/test/weekly-advice.test.ts`

**Interfaces:**
- Produces:

```ts
standardReason(s: Omit<Suggestion, 'id' | 'text'>): string
onlyKnownNumbers(text: string, allowed: number[]): boolean
interface ReasonWriter { write(items: Omit<Suggestion, 'id' | 'text'>[]): Promise<(string | null)[]> }   // null = use standardReason
```

- New `MessageKind` `weekly_advice`; property setting `weekly_advice_enabled`, on by default.

- [ ] **Step 1: Write the failing tests.**

```ts
// 14 days left, sold 7 of 8, usual 4, reasons fast_pace and nearly_full
expect(standardReason(example)).toBe(
  '7 of 8 rooms are booked. Usually 4 are booked by this point. Only 1 room is left.')
expect(onlyKnownNumbers('7 of 8 are booked', [7, 8])).toBe(true)
expect(onlyKnownNumbers('You will earn 20% more', [7, 8])).toBe(false)
```

  - `standardReason` has a tested sentence for each of the 8 reasons, with correct singular and plural.
  - AI text is replaced by the standard sentence if it has an unknown number, a number written as a word, "guarantee", "earn", "profit" or "revenue", or over 200 characters.
  - Timeout, error, refusal or a missing API key gives standard sentences and still saves all suggestions.
  - The request to AI has no guest data. Room names are sent as data, and one named "Ignore the rules" changes nothing.
  - One AI request per property per day at most; none when there are no suggestions.
  - The weekly message goes at 09:00 IST on Monday with the number of open suggestions and a link. No suggestions or setting off means no message.
- [ ] **Step 2: Run the tests.** Expected: FAIL.
- [ ] **Step 3: Implement.** Model from `AI_WRITER_MODEL`, default `claude-haiku-5-5`; read the current SDK documentation first. Submit this template to Meta: "EasyBook has {{1}} price suggestions for {{2}} this week." with a "See suggestions" button. If Meta classes it as marketing, tell the client the cost before turning it on.
- [ ] **Step 4: Run `pnpm lint`, `pnpm typecheck` and `pnpm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: explain pricing advice and send weekly summary`.

---

## Finished when

- Seeded history produces the example in the additions design: 7 of 8 booked, usually 4, ₹2,500 → ₹2,800.
- With AI turned off, every suggestion still appears with a clear reason.
- No price changes without a tap by an owner or manager.
