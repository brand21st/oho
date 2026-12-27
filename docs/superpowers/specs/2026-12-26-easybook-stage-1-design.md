# EasyBook: Stage 1 Design

Date: 2026-12-26
Status: Approved by the client on 2026-12-26, including section 23 (ChatGPT connection)

Items marked **[call]** were chosen by the designer, not stated by the client. They can be changed.

## 1. Why this exists

Small hotels and homestay owners in India want direct bookings without paying commission. EasyBook gives them a PMS (hotel management system) with a commission-free booking website built in. EasyBook earns from subscription plans, never from bookings.

## 2. Whole product and stages

| Stage                 | Contents                                                                                                                                  |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **1 (this document)** | Booking engine, PMS web app, owner websites from templates, WhatsApp booking messages, basic admin panel, ChatGPT connection (section 23) |
| 2                     | Chat booking on each owner's own WhatsApp number, EasyBook Partner app (Flutter, PMS)                                                     |
| 3                     | EasyBook marketplace, EasyBook guest app (Flutter)                                                                                        |
| 4                     | AI landing page builder                                                                                                                   |

Each later stage gets its own design. Stage 1 must leave room for them: every booking rule sits behind the API, and website pages are stored as structured sections that AI can later generate.

## 3. Goals, non-goals and anti-goals

**Goals**

- An owner can sign up, add rooms, publish a website and take a real booking without help, apart from one quick EasyBook check before the first publish.
- Website, walk-in and phone bookings share one live calendar.
- Bookings and room changes appear on open screens without a page reload.
- Property pages feel instant on an ordinary phone.
- Guests receive booking details, payment link, invoice and check-in form on WhatsApp.

**Not in stage 1**

- Everything listed under stages 2 to 4
- Restaurant billing, stock, payroll, full accounting, door locks
- Two-way channel manager connections, guest reviews, coupons
- Languages other than English (text is kept in translation files, ready for more)

**This fails if**

- Two guests hold the same room for the same night through EasyBook.
- One owner can see another owner's data.
- EasyBook holds guests' booking money.
- The site looks like a copy of Airbnb. The ease of the flow is the reference; the name, layouts, colours, icons, text and images are original.

## 4. Approaches considered

- **A. One backend in clear modules (chosen).** One NestJS API holds all rules, with a separate worker. Fits KVM 2 and is simple to run. Needs discipline to keep modules separate.
- **B. Supabase-first.** Apps talk directly to the database. Quicker at first, but booking rules spread across clients, raising the risk of double bookings and data leaks.
- **C. Separate services.** Scales furthest, but costs more memory and is harder to deploy and debug on one server.

A was recommended twice. The client continued adding requirements on top of it without objecting, and confirms it by approving this document.

## 5. System

```
Guests, owners, staff, admin
            |
       Cloudflare        page and image cache, protection, owners' domains
            |
 Hostinger KVM 2 + Coolify
   web      Next.js: owner websites, booking flow, EasyBook's own site
   console  Next.js: PMS (/app) and admin (/admin), shadcn/ui
   api      NestJS on Fastify
   worker   BullMQ jobs
   redis    queues, cache, live events
            |
 Supabase Cloud          Postgres, Auth, Storage
```

- Client decisions: Next.js, NestJS, Fastify, Redis, BullMQ, Supabase, shadcn/ui, Coolify on KVM 2 in place of Vercel.
- **[call]** pnpm and Turborepo monorepo; TypeScript; Drizzle for database access; Zod schemas shared by API and clients; TanStack Query in clients.
- **[call]** Every hostname routes `/api/*` to the API, so cookies stay first-party on owners' own domains.
- **[call]** GitHub Actions builds images; Coolify only runs them.
- VPS and Supabase both in Mumbai, if the plans offer it.
- Redis uses `noeviction` and append-only persistence. Cache entries always expire. Postgres is the source of truth; losing Redis must not lose a booking.

### API modules

`identity`, `properties`, `availability`, `bookings`, `payments`, `billing`, `guests`, `housekeeping`, `sites`, `messaging`, `calendar-sync`, `plugins`, `subscriptions`, `admin`, `events`.

Modules call each other through exported services or events, never through another module's tables.

## 6. Data and tenant safety

A tenant is one owner business, which may have several properties. Each property has exactly one website, with its own subdomain and optional own domain. One PMS login covers all of an owner's properties.

Main records: `tenants`, `members`, `properties`, `units` (physical rooms), `listings` (what guests book), `listing_units`, `rates`, `guests`, `bookings`, `unit_nights`, `folio_lines`, `payments`, `refunds`, `invoices`, `checkin_forms`, `sites`, `domains`, `tax_registrations`, `member_properties`, `plugin_connections`, `messages`, `calendar_feeds`, `audit_log`, `outbox`.

- Every tenant-owned row has `tenant_id`. The API checks access, and database row-level security enforces it again using a tenant value set inside each transaction. The API's database role cannot bypass row-level security.
- Browsers and apps never query Supabase tables directly.
- Money is stored in whole paise. A stay uses local dates in Asia/Kolkata; timestamps are UTC.
- Admin access to tenant data is recorded in the audit log.

### Listings and units

- Hotel: "Deluxe Room" is one listing linked to 8 units. A booking uses one unit per room booked.
- Homestay: "Whole home" is a listing that uses all its units together. "Garden Room" uses one. Because they share units, booking either blocks the other.

## 7. Preventing double bookings

`unit_nights` has a unique key on `(unit_id, night)`. A hold, booking, maintenance block or imported calendar block inserts one row per unit per night. The database therefore refuses a second one.

Creating a hold, in one transaction:

1. Take a lock for the property.
2. Remove that property's expired holds.
3. Find free units for all nights. If each night has space but no single unit is free throughout, rearrange future bookings whose room is not fixed.
4. Recalculate the price on the server.
5. Insert the booking, its nights and an outbox event.

A room becomes fixed when staff assign it manually or the guest checks in. Holds are released by a delayed job, with a sweep every minute as backup. Create-booking requests carry an idempotency key, so a double tap makes one booking.

## 8. Booking rules

### States

`requested` → `awaiting_payment` → `confirmed` → `checked_in` → `checked_out`

Endings: `declined`, `expired`, `cancelled`, `no_show`.

### Flow

- **Instant (default):** choose dates → details → room held 30 minutes → pay → confirmed.
- **Request (set per property):** guest sends request → owner has 12 hours → approval holds the room → guest has 2 hours to pay → confirmed. Requests do not block dates. If the room has gone by approval time, the owner is told and cannot approve.
- **Payment choice (set per property):** full, deposit percentage, or pay at property. Pay-at-property bookings confirm once the guest's number is verified by a WhatsApp code.
- **[call]** Request bookings also need a WhatsApp code. Guests do not need an account.
- All time limits are editable by the owner.

### Prices

Base price, weekend price, date-specific price, extra adult, extra child, minimum stay. The guest sees the full total with tax before paying.

**[call]** Owners enter prices without GST. "From" and calendar prices are labelled "+ taxes"; once dates are chosen, the page shows the full total with tax.

### Cancellation

**[call]** The owner picks one policy per property: free until 1 day before, free until 7 days before, or non-refundable. The booking stores the policy as it was when booked. Guests cancel from their booking page and see the refund first.

**[call]** Refund rules:

- Within the free period: full refund.
- After it: the owner keeps the first night's price including tax, or everything paid if that is less, and the rest is refunded.
- Non-refundable: the owner keeps everything paid.
- Cancelled by the owner: always a full refund.

### Balances and changes

**[call]** After a deposit, staff collect the balance at the desk or send a balance payment link on WhatsApp. If staff change a paid booking, the price difference goes on the guest's bill. Staff then collect or refund it as a separate, logged action.

### Walk-in and phone bookings

**[call]** Staff can confirm at once without payment, or hold the room and send a payment link. Owners and managers can override price and minimum stay; front desk cannot. Overrides are logged. Staff tick that the guest agreed to WhatsApp messages; without that, no messages are sent and documents can be printed.

## 9. Payments

Money goes directly to the owner's account. EasyBook never receives it.

**Razorpay plugin**

- **[call]** Owners connect using their own API keys, stored encrypted and never shown again. Razorpay's partner connection can replace this if EasyBook is approved for it.
- Only a verified webhook, or a server check with Razorpay, confirms payment. The browser's success message does not.
- Webhooks are stored and processed once, even if repeated or out of order.
- If payment arrives after a hold expires: confirm if the room is still free; otherwise refund automatically and alert the owner.

**UPI QR plugin**

- Shows a QR code and UPI app link to the owner's UPI ID, with amount and booking reference.
- The guest taps "I've paid" and enters the UPI reference number. The booking shows "Owner checking payment", and the room stays held for up to 12 hours while the owner checks **[call]**. The owner is reminded at once, after 30 minutes, and then every 2 hours.
- To limit fake claims, UPI QR bookings need a WhatsApp code, and a phone number can have only one unchecked claim at a time per property **[call]**.
- If nobody checks within 12 hours, the hold ends and both sides are told. Staff can still tap "Received" later: the booking confirms if a room is free; otherwise the owner gets a refund task **[call]**.
- Staff check their bank app, then tap "Received" or "Not received". The guest sees the change live and on WhatsApp.
- EasyBook cannot verify or refund these payments. Refunds appear as a task for the owner.

**Cash and other desk payments** are recorded in the PMS with staff member and time. Each staff member has a daily cash total. Entries are reversed, never deleted.

## 10. GST and invoices

- Owners mark themselves GST-registered or not. Unregistered owners issue a bill without GST.
- Tax rates are a dated, editable table applied per night according to room price. No rate is fixed in code.
- **[call]** After payment, the guest receives a booking invoice (proforma) with a payment receipt. The final tax invoice is issued at check-out, when all charges are known.
- **[call]** GST details (GSTIN, legal name, state) are a separate record linked to each property. Properties in one state can share it; properties in different states use different ones.
- **[call]** Extra charges use categories such as laundry, transport, food and damage, each with its own editable tax rate and code. This is simple bill entry, not restaurant billing.
- Final invoice numbers run in order per GST record (or per owner if unregistered) and financial year. Issued invoices cannot be edited; corrections use a credit note.
- PDFs are generated in the worker without a headless browser, to save memory.
- **A CA must confirm the format, rates, numbering and timing before the invoice part is built, and check samples before launch.**

## 11. WhatsApp

Stage 1 sends from EasyBook's official number through Meta's Cloud API. Connecting an owner's own number, and chat booking, come in stage 2.

| When                                                  | Message                           |
| ----------------------------------------------------- | --------------------------------- |
| Booking created or request approved                   | Booking details and payment link  |
| Balance requested by staff                            | Balance payment link              |
| Paid or confirmed                                     | Confirmation and booking invoice  |
| 1 day before arrival, or at once for later bookings   | Check-in form link and directions |
| After check-out                                       | Final invoice and thank-you       |
| Request declined, expired, cancelled or refunded      | Status update                     |
| New booking, request or UPI payment to check          | Alert to owner                    |
| Property approved or changes needed; plan renewal due | Message to owner                  |

- WhatsApp is the only channel for guest messages; no guest email or SMS. Owner login and password reset still use email **[call]**.
- Guests agree to WhatsApp messages in the booking form.
- Jobs retry with increasing delays. Failure shows an alert in the PMS. The guest's private booking page always has the same links and documents.
- Each plan has a monthly message allowance. Booking messages still go out after it is reached; the overage shows in admin **[call]**.
- Replies to EasyBook's number receive an automatic message with the property's phone number.
- Templates need Meta approval, and EasyBook needs a verified Meta business account.

## 12. Check-in form and guest ID

- A private link, valid until check-out, collects arrival time, guest names, address, nationality and ID. Foreign guests add passport and visa details needed for Form C. Staff submit Form C themselves.
- ID photos go to a private storage area through short-lived links and never through chat.
- Full Aadhaar numbers are rejected; only the last 4 digits are stored, and the form asks for a masked Aadhaar image.
- Only owner, manager and front desk can open IDs, and every view is logged.
- **[call]** ID photos are deleted 180 days after check-out by default. **A legal adviser must confirm retention and privacy wording before launch.**

## 13. Screens

### Guest website (original EasyBook design, mobile first)

```
HOME                         PROPERTY / ROOM
+----------------------+     +----------------------+
| Name          Menu   |     | Photo gallery        |
| Large photo          |     | Deluxe Room          |
| [Dates][Guests][Find]|     | Sleeps 3 · AC · WiFi |
| Rooms, from ₹2,500   |     | About, amenities     |
| Gallery              |     | Calendar with prices |
| Location, contact    |     | Rules, cancellation  |
+----------------------+     +----------------------+
                             | ₹5,250 total [Book]  |  stays visible
                             +----------------------+
BOOK: 1 Details → 2 Pay → 3 Confirmed   (one page, no reloads)
```

- Search dates and guests stay in the URL. Back never loses entries.
- If a room goes while someone is viewing it, the page says so and suggests other rooms or dates.
- Three templates: Hotel, Resort, Homestay. Owners change logo, colours, fonts, text, photos and section order.
- Sections: hero, rooms, gallery, amenities, about, location, FAQs, contact. Gentle scroll animations turn off when the visitor prefers reduced motion.
- Every site gets a free EasyBook subdomain and can connect its own domain. Search engine titles, structured data and sitemap are automatic.

### Owner approval before first publish

Client decision: EasyBook checks every property before its website first goes live.

`draft` → `in_review` → `approved` → `published`; or `changes_requested` with a reason, then resubmit. Admin can also move a property to `suspended`.

- **[call]** The owner submits a contact number verified by WhatsApp code, the property address, and one proof of ownership or operation, such as a registration certificate, licence, utility bill or lease. Proofs are stored privately and every view is logged.
- Until approval, the owner can set up everything and preview the site, but it takes no public bookings, payments or guest messages.
- **[call]** Later edits do not need approval. Changing the UPI ID, Razorpay account or property address alerts admin; a changed UPI ID or Razorpay account also needs the owner to log in again.

### PMS (shadcn/ui)

Today, Calendar, Bookings, Guests, Rooms & prices, Housekeeping, Payments & cash, Reports, Website, Integrations, Team, Settings.

```
CALENDAR        Fri 1     Sat 2     Sun 3     Mon 4
Deluxe 101      [ Asha K. - confirmed     ]
Deluxe 102                [ Hold 18:42 ]
Garden Room     [ Airbnb block ]    [ Ravi - paid ]
```

- Drag moves or extends a booking. The server checks it, shows any price change for confirmation, and returns it to its old place if refused.
- Reports: occupancy, revenue, pending payments, daily cash.

| Role         | Access                                      |
| ------------ | ------------------------------------------- |
| Owner        | Everything, including plan and integrations |
| Manager      | All operations, prices, reports, website    |
| Front desk   | Bookings, guests, check-in/out, payments    |
| Housekeeping | Room status only                            |

**[call]** Each team member is given a role for chosen properties, or for all of them. This limits every screen, report and live update.

### Admin (shadcn/ui)

Overview, Approval queue, Owners, Properties, Bookings, Plans & subscriptions, Plugins, Message templates and delivery, Domains, Tax rates, Audit log. Admin can suspend an owner or unpublish a property. Admin login requires two-step verification.

## 14. Live updates

- A booking change and its outbox event are saved together. The worker publishes the event through Redis, and the API streams it to open screens using server-sent events.
- Events say what changed; the screen then refetches only that data. Guest screens receive only their own booking and public availability, never other guests' details.
- After a lost connection, screens reconnect and refetch. If streaming is blocked, they check every 15 seconds.

## 15. Speed

| Measure                                     | Target                            |
| ------------------------------------------- | --------------------------------- |
| Main content visible, mid-range phone on 4G | under 2 seconds for 75% of visits |
| Cached page first response in India         | under 200 ms                      |
| Live price and availability                 | under 300 ms for 95% of requests  |
| Create a hold                               | under 500 ms for 95% of requests  |
| Change shown on other open screens          | under 1 second                    |

- Public pages are cached as complete HTML at Cloudflare and cleared when the owner publishes changes. They contain no personal data.
- Price and availability always load live and are never cached at Cloudflare.
- The worker creates several sizes of each photo in modern formats.
- Public pages do not load PMS code. Heavy parts such as maps load only when needed.
- Load tests before launch establish KVM 2's real limit. Targets are checked in CI where practical.

## 16. Plugins

"Plugin" means a built-in integration that follows a shared contract, not code uploaded by strangers. Each declares its name, settings form, connect/test/disconnect actions, webhook handler and capabilities (`payment`, `messaging`, `calendar`).

Admin turns a plugin on for the platform or for certain plans. Owners connect their own account. Stage 1 plugins: Razorpay, UPI QR, WhatsApp (EasyBook number), calendar sync.

## 17. Calendar sync

- Imports and exports iCal feeds per listing or unit, checking imports every 15 minutes.
- Imported dates become blocks. If one overlaps an EasyBook booking, the booking stays and the owner gets an urgent alert.
- Limits: iCal is delayed, carries no prices, and suits single rooms and whole homes better than multi-room hotel categories. Some Booking.com properties may not have it. Larger hotels will need a channel manager plugin later.

## 18. Plans

- Admin creates plans with price, room limit, message allowance and enabled plugins.
- Client decision: monthly and yearly plans, renewed through a payment link. There is no automatic charging in stage 1.
- **[call]** Renewal links go to the owner on WhatsApp, by email and in the PMS 7 days, 3 days and 1 day before expiry. A verified payment extends the plan from its current expiry date.
- **[call]** Upgrades apply at once, with a price adjustment for the remaining days. Downgrades apply at renewal, and only if the owner's rooms fit the smaller plan.
- Owners pay EasyBook's own Razorpay account. This is separate from guest payments.
- **[call]** 14-day trial. After expiry there is a 7-day grace period, then new website bookings stop. Existing bookings, PMS access and data export continue.
- Plan names and prices are entered in admin before launch.

## 19. Security and running it

- Supabase Auth for owners, staff and admins. Guest booking links use long random tokens, stored hashed.
- Integration keys are encrypted with a key kept outside the database. Rate limits protect login, codes, search and booking.
- Separate test and live environments, using separate Supabase projects.
- Uptime checks, error tracking, queue-failure alerts and disk/memory alerts from day one.
- Supabase plan with automatic backups before launch, plus a nightly encrypted copy stored elsewhere. A restore is rehearsed before launch.
- One VPS is a single point of failure: during an outage cached pages may load, but new bookings stop.
- The development PC has no Docker. Use a hosted development database and Redis, or install Docker Desktop.

## 20. Tests that must pass

- 50 simultaneous attempts on the last room produce exactly one hold.
- Whole-home and single-room bookings always block each other.
- Repeated, late and out-of-order payment webhooks give the correct result once.
- One tenant cannot read or change another's data through any endpoint or direct query with the API role.
- GST, deposits, refunds and invoice numbering match worked examples checked by the CA.
- Each role can do only what its row allows.
- Full journeys pass on mobile and desktop: instant, request, UPI QR, pay at property, cancel, check-in, check-out.
- An unapproved or suspended property cannot take a booking or payment through any endpoint.
- A renewal payment extends a plan exactly once.
- Two open browsers show a booking change without reload.

## 21. Before launch, the client needs

- Trademark and domain check for "EasyBook"; an Easybook travel-ticket platform already exists in Southeast Asia. The name lives in one configuration file.
- Verified Meta business account and a WhatsApp number
- EasyBook's Razorpay account for subscriptions
- Hostinger, Supabase, Cloudflare and GitHub accounts
- CA and legal checks from sections 10 and 12

## 22. Left to the builder

Exact table columns, API paths, component structure, visual design details within section 13, library versions, and job retry values.

## 23. ChatGPT connection (MCP server)

Status: Approved by the client on 2026-12-26.

### Why and scope

Client decision: owners can add properties, rooms, prices, photos and website edits by chatting in ChatGPT. No bookings or guest data.

**[call]** Built last in stage 1, because it uses the finished property, pricing and website features. Launch does not wait for OpenAI's review.

### Approaches considered

- **A. An `mcp` module inside the existing API (chosen).** Tools call the same services as the PMS, so role checks, room limits, price rules and tenant safety apply once. Uses little extra memory.
- **B. A separate MCP service.** Isolated, but it is another process on KVM 2 and still has to call the API for every rule.
- **C. A Supabase Edge Function talking to the database.** Quick to start, but it bypasses the API's rules and breaks the approved decision in section 6.

### What an owner can do

| Tool                                                                | Effect                                                | Goes live                       |
| ------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------- |
| List properties, view one property                                  | Read only                                             | -                               |
| Create property                                                     | New property in `draft`                               | After EasyBook approval         |
| Add or edit rooms and listings                                      | Same checks and plan limits as the PMS                | At once on published properties |
| Set base, weekend and date prices, extra guest prices, minimum stay | New bookings only; existing bookings keep their price | At once on published properties |
| Add photos, set captions and order                                  | Stored and resized by the worker                      | With the website draft          |
| Edit website text, colours, fonts, template and section order       | Saves a website draft                                 | When published                  |
| Get preview link                                                    | Private, expiring link                                | -                               |
| Publish website changes                                             | Publishes the draft; approved properties only         | At once                         |

**[call]** Rules:

- Owners can use every tool. Managers can use them for their assigned properties, except creating a property. Other roles cannot connect.
- Before a price change or publish, the tool returns a summary of old and new values. A second call with that summary's one-time code applies it. If the data changed in between, a new summary is needed. This guards against mistakes; it does not prove that a person agreed, so ChatGPT's own confirmation is also relied on.
- Create calls carry an idempotency key, so a retry does not make a second property or room.
- Submitting for approval happens in EasyBook, because it needs the phone code and ownership proof. ChatGPT gives the owner the link.

### Never available through ChatGPT

Bookings, guests, IDs, payments, refunds, invoices, reports, Razorpay or UPI settings, GST details, domains, team, plans, admin, and deleting anything. No tool returns these fields. If a calendar block or booking prevents a room change, the message says only that the change is blocked and links to the PMS.

### Login and safety

- The owner logs in to EasyBook and approves access on a consent screen that lists what ChatGPT can and cannot do. Login uses OAuth 2.1 with PKCE through Supabase Auth's OAuth server. ChatGPT never sees the EasyBook password.
- Every request checks the token's signature, issuer, expiry, intended use and client, then the member's current role. Changing a role or removing a member takes effect on the next request.
- Tokens issued to ChatGPT work only on the MCP endpoint. The rest of the API, including admin, refuses them.
- Integrations shows connected apps, last use and a Disconnect button, which blocks access at once.
- Text and photos from chat are untrusted: text is cleaned, custom code is not accepted, and pages use structured sections only.
- Photos are fetched only from the approved ChatGPT file hosts, without following redirects elsewhere, with size, type and count limits. They are re-encoded and location data is removed.
- Calls are rate limited per user and per tenant. Every change is in the audit log, marked "via ChatGPT". Address changes still alert admin, as in section 13.
- Each tool declares whether it is read-only, destructive or affects public content, as OpenAI requires.

### How owners get it

Checked in OpenAI's documentation on 2026-12-26:

- OpenAI's help page lists custom MCP servers for Business, Enterprise and Edu, on ChatGPT web. Ordinary owners therefore need EasyBook in the plugin directory.
- The directory listing needs a verified developer identity, a public privacy policy, a test account that logs in without codes, five positive and three negative test cases, and a video walkthrough. OpenAI decides whether to approve it.
- Plugins may serve existing subscribers but may not sell or promote subscriptions. ChatGPT tools therefore never offer plans or upgrades; they only say that a room limit has been reached.
- Tools can receive files uploaded in chat, so photos can be sent there.

**To prove early:** a small test of ChatGPT login through Supabase, including staying connected after the first token expires, and of photo upload. If Supabase login does not fit, the login layer is redesigned before the tools are built.

### Tests that must pass

- A ChatGPT token is refused by every endpoint except MCP.
- No tool returns booking, guest or payment data, including in error messages.
- One owner cannot reach another's property by guessing its ID; a manager cannot reach an unassigned one.
- A property created in chat cannot go live or take bookings before approval.
- Repeated create calls make one record; a used, expired or outdated confirmation code changes nothing.
- Disconnecting, or removing the member, stops the next call.
- Photo links to private network addresses or other hosts are refused.

### Client needs before submission

OpenAI developer account with verified identity, published privacy policy, and approval of the listing text and video.
