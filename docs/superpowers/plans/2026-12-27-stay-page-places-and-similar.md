# Places to Visit and Similar Stays Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Two sections at the end of `/stays/[slug]`: real places to visit in the town, and up to 8 similar stays.

**Architecture:** The stays API ranks the cached public stays and sends 8. The page streams that row in, so it can never hold back or break the stay. Guides are a JSON file read only by server components.

**Tech Stack:** NestJS 12, Next 16.5, React 19.3, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-27-stay-page-places-and-similar-design.md`

## Global Constraints

- No price or `₹` in the page's HTML; the stay page stays under 170,000 bytes of compressed JavaScript.
- Only published stays. No database change. No new dependency.
- Links to `https://www.google.com/maps/search/?api=1&query=<place>, <town>, <state>` in a new tab; nothing goes to Google before the press. No distances, hours or fees.
- Contrast 4.5:1, touch targets of 44 px, usable by keyboard.
- Unfinished booking work is in the same folder: commit by explicit path only.

## Review Focus

- Similar stays answer slowly: the stay shows at once and the row arrives later or not at all (task 3, slow API test).
- The stay viewed is full, or too small for the guests: the row still ranks by its town and type (task 1).
- A suspended stay is still in the saved results: it is not suggested (task 1).
- Two towns share a name in different states: neither counts as "same town", and guides are not mixed up (tasks 1 and 2).
- The guest changes dates on the page: row, prices and links follow (task 3).

### Task 1: Similar stays in the API

**Files:** create `apps/api/src/stays/similar-stays.ts`, `apps/api/test/similar-stays.test.ts`; modify `stays.service.ts`, `stays.controller.ts`; test also in `apps/api/test/stays.test.ts`.

**Produces:** `GET /api/public/stays/:slug/similar?guests&checkIn&checkOut` → `StayCard[]`, and
`rankSimilar<T extends Place>(viewed: Place, others: T[]): T[]` with `Place = Pick<SearchRow, 'slug' | 'kind' | 'city' | 'state' | 'amenities'>`.

- [ ] Failing unit tests of `rankSimilar`: order is same town and state, then same kind in the same state, then the rest; within each group most shared amenities first, ties keep their order; the viewed stay is left out; a stay with nothing in common is left out; the same town name in another state is not the same town.
- [ ] Failing API tests: for `the-blue-house-wayanad` 8 cards, first `kabani-hill-resort`, never itself, no `paise|tenant|owner` key; with dates (11 to 13 January 2027) `kabani-hill-resort` is gone and every card is in the dated search; a viewed stay that is itself full (`kabani-hill-resort`) and `guests=30` answer 200; suspended stays disappear at once; unknown and suspended viewed stays 404; bad dates 422 `INVALID_STAY`.
- [ ] Implement `StaysService.similar(slug, dates)`: read the viewed stay with `public_stay`, the others with `search`, rank, first `SIMILAR_STAYS = 8`.
- [ ] Run `pnpm --filter @easybook/api exec vitest run test/similar-stays.test.ts test/stays.test.ts`: all pass. Commit.

### Task 2: Town guides

**Files:** create `apps/web/messages/town-guides.json`, `apps/web/lib/town-guide.ts`, `apps/web/test/town-guide.test.ts`.

**Produces:** `townGuide(city: string, state: string): GuidePlace[]` (empty without a guide), `GuidePlace = { name: string; about: string; href: string }`.
File shape: `[{ "city", "state", "places": [{ "name", "about" }] }]`.

- [ ] Failing tests: each of the 12 demo towns gives 5 places with a name and an `about` of at most 70 characters; an unknown town and `Jaipur, Kerala` give `[]`; names are unique within a town; the first Wayanad `href` decodes to `Edakkal Caves, Wayanad, Kerala`; no `about` has a digit followed by km, a rupee sign or an opening time.
- [ ] Check every description against Wikipedia or an official tourism site, write the file, run the tests. Commit.

### Task 3: Both sections on the page

**Files:** create `apps/web/components/stays/town-places.tsx` (server), `similar-stays.tsx` (server, async), `similar-row.tsx` (client), `apps/web/e2e/stay-more.spec.ts`, `apps/web/e2e/no-similar-api.mjs`; modify `lib/api.ts`, `page.tsx`, `messages/en-server.json`, `components/home/home-feed.tsx`, `playwright.config.ts`.

**Consumes:** tasks 1 and 2. **Produces:** `getSimilarStays(slug, query): Promise<StayCard[]>`, empty on any failure or after 4 seconds.

- [ ] Failing browser tests, on desktop and phone: the 5 Wayanad links with `target="_blank"` and `rel="noopener noreferrer"`, and no request to Google; the row has 8 cards, first the other Wayanad stay; prices arrive and HTML has no `₹`; with dates and guests in the address the card opens a page with the same ones; changing guests updates the links; axe finds nothing; place links are at least 44 px high; both sections missing cleanly on port 3102, whose API answers 500 for similar stays, or never for one slug.
- [ ] Implement. Places go last inside `RoomDates`; the row goes below it at full width in `<Suspense fallback={null}>`. Reuse `StayRow` and the home page's `Tiles`.
- [ ] `next build`, browser tests, page size, screenshots at both widths. Commit.

### Task 4: Finish

- [ ] Whole test suite, lint, types; one independent review; fix Critical and Important findings with failing tests first.
