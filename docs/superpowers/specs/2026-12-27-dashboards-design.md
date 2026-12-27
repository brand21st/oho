# EasyBook: Hotel Dashboard and Admin Panel

Date: 2026-12-27
Status: **Approved by the client on 2026-12-27**

This adds detail to `2026-12-26-easybook-stage-1-design.md` (the "main design"), sections 13, 14 and 19. If the two disagree, the main design wins, except for the changes listed in section 12 here.

**[client]** = the client said or chose this. **[call]** = chosen by the designer and can be changed.

Approved mockups, which work with sample data when opened in a browser:

- Hotel dashboard: `docs/superpowers/mockups/dashboards/hotel.html`
- Admin panel: `docs/superpowers/mockups/dashboards/admin.html`

They fix the layout, wording and order of actions. Their code is throwaway and is not reused. Where a mockup and this document differ, this document wins.

## 1. Why this exists

Small hotels and homestays in India run the day from a phone or one desk computer. They need to know what to do next, not study charts. EasyBook's own team needs to check hotels and keep the service honest without touching guests' private details.

**It works if**

- A front desk person can check a guest in from the first screen, on a phone, without training.
- Nothing on a screen is pretend: every number and button uses real saved data.
- A change on one screen appears on others within a second.

**It fails if**

- Staff press a button and nothing is saved, or money looks recorded when it is not.
- One hotel can see another's data, or a hotel login can open the admin panel.
- EasyBook's team can read guests' phone numbers, IDs or messages.
- It looks like a generic admin template.

## 2. Goals and limits

**In this design:** the shared app, sign-in and first setup, the hotel's daily screens, rooms and prices, guests, team, hotel settings, and the admin panel.

**Not in this design:** the website editor (Part 3), check-in form pages (Part 5), reports and calendar sync (Part 7), WhatsApp inbox (Part 8), and guest accounts. **[client]** Guests keep a private booking link and get no dashboard.

## 3. Approaches

- **A. Real screens, step by step (chosen by the client).** Each step saves real data and can be used when finished. Some menu items arrive later.
- **B. Every screen first with sample data, then connect.** Shows the whole app sooner, but the mockups already do that. It looks finished while saving nothing, and parts are built twice.
- **C. A ready-made shadcn admin template.** Faster lists and forms for admin, but the calendar, Today and check-in are still made by hand, and the approved look is lost.

First screen for hotel staff: **[client]** "Jobs first" was chosen over "Calendar first" and "Numbers first".

## 4. The app

- One Next.js app, `apps/console`, as the main design says. Hotels use `/app`, EasyBook's team uses `/admin`. shadcn/ui, TanStack Query, React 19, Tailwind 4, with the same versions as `apps/web`.
- **[call]** shadcn components live inside `apps/console`. A shared package is made only when a second app needs them.
- **[call]** The hotel and admin areas have separate layouts and page bundles. Hotel pages never download admin code.
- Every rule stays in the API. The console never talks to the database, and hides actions a role cannot use only as a courtesy; the API refuses them anyway.
- Text lives in message files, as in `apps/web`. Dates are India dates. Money arrives in paise and shows as `₹2,500`.

### Look

- **[client]** shadcn/ui, in the colours and fonts of the guest pages: ink green, paper, marigold, mist; Bricolage Grotesque for headings, Instrument Sans for text.
- Yellow panels mean "needs an answer". Red is only for money owed, failures and actions that take something away. Colour is never the only sign; there is always a word.
- Status colours on the calendar: dark green in room, light green booked, yellow outline held and not paid, striped blocked.
- Hotel sidebar is light. Admin sidebar is dark green, so nobody confuses the two.
- On phones: bottom bar with four main screens and More; tables become rows; details fill the screen; touch targets at least 44px. Everything works from 360px wide.
- Light mode only for now **[call]**.
- Meets WCAG AA. Everything that can be dragged can also be done with a form and a keyboard.

### Common behaviour

- Details and "New booking" open in a side panel with their own web address, so Back closes them and a link can be shared inside the team.
- Buttons show they are working and cannot be pressed twice. New bookings send one idempotency key per form.
- A failed save keeps what was typed and says what to do. Offline shows a bar, and saving is paused, never queued.
- **[call]** Nothing shows as saved until the API confirms it. No optimistic updates for bookings, money or room status.
- Live updates: the screen listens to `GET /api/properties/:id/events`, then refetches only what changed. The stream needs the login header, so it is read with `fetch`, not `EventSource`. After a drop it reconnects and refetches; if streams are blocked it checks every 15 seconds.
- A menu item appears only when its screen works.

## 5. Sign-in, roles and first setup

**Sign-in.** Supabase Auth with email and password, email confirmation and password reset. A session stays signed in on the device until sign-out.

- **[call]** Local work and automatic tests use a development sign-in that issues tokens from a local key. It is refused when `NODE_ENV` is `production`, and a test proves it. A real Supabase test project is needed before the first deployment, not before building.
- New endpoint `GET /api/me`: the person's name and email, their businesses with role, and whether they are an EasyBook admin. The console sends `X-Tenant-Id` for the chosen business.
- Someone with several businesses chooses one and can switch. Property switching stays in the top bar and remembers the last one on that device. Screens show one property at a time.

**First setup**, for an owner without a business. It can be left and continued:

1. Business name, the owner's own name and mobile number.
2. First property: name, type, street address, town, state, PIN code and the hotel's phone number.
3. Rooms: "How many Deluxe Rooms? Numbered from 101", which creates the units and the room type together. Homestays can also offer the whole home.
4. Price for each room type: normal night, weekend night, guests included.

Then Today opens (Housekeeping, until step 2 is built). From step 2 the hotel can take walk-in and phone bookings at once, without waiting for approval.

- **[call]** The names, numbers and address are new stored fields, added in step 1. Numbers count as unchecked until admin calls (section 8) or a WhatsApp code confirms them. A business created before this is asked for them at its next sign-in.
- **[call]** From step 2, setup ends with "Is anyone staying now?", which opens "Add a guest already here" (section 6).

**Who sees what**

| Screen | Owner | Manager | Front desk | Housekeeping |
|---|---|---|---|---|
| Today, Calendar, Bookings, Guests | yes | yes | yes | no |
| Housekeeping | yes | yes | yes | yes, and it is their first screen |
| Rooms & prices, hotel settings | yes | yes | no | no |
| Payments & cash | yes | yes | yes, own cash only | no |
| Team, plan, payment accounts | yes | no | no | no |

**[call]** Housekeeping sees room, next arrival time and nights left, but no guest names, phones or prices. Their screen uses its own endpoint that leaves these out. This holds for the whole API, not just the screen: `GET /api/properties/:id` leaves out rates for them, and their live stream carries only room changes (room, status, dates), with no booking or guest details.

**Team** (owner only). The owner enters a name, email, role and properties and gets a link to send, for example on WhatsApp. **[call]** The link works once, for 7 days, and only for that confirmed email. The owner can change a role, cancel a link or remove a person; removal takes effect on their next request. The owner's own membership cannot be removed or changed here. This needs a new `invitations` table.

## 6. Hotel screens

### Today

In this order: Needs your answer, Arriving, Leaving, Rooms now. A panel with nothing in it says so in one line.

- **Needs your answer** holds only things a person must decide: booking requests, UPI payments to check and undelivered messages. All three arrive in step 4, because an approved request must be paid for within its time limit and would otherwise always expire. In step 2 the panel is left out. Oldest deadline first. The main button does it at once; only "Decline" and "Not received" ask to confirm.
- **Arriving:** booked guests due today. **[call]** Guests who were due earlier and never came stay at the top as "Expected yesterday", with Check in and No-show as actions. **[call]** They can be checked in until the hotel's check-out time on their last day, so a one-night guest who arrives at 00:30 is not turned away. Today the engine refuses this from midnight; step 2 changes it.
- **Leaving:** guests in rooms whose last night has passed. **[call]** Overdue guests stay at the top as "Should have left yesterday".
- Checked-in and checked-out guests stay in the list for the day, marked done.
- **Rooms now** shows each room as Leaving, In room, To clean, Arriving, Free, Blocked or Repair. A tap opens the booking or room.
- One request, `GET /api/properties/:id/today`, fills the screen. "Today" is decided by the server.

### Calendar

- Rooms down the side grouped by room type, days across: 10 on a computer, 4 on a phone. Move by a week or by 3 days, or jump to a date.
- Tap a free day: New booking opens with room and date filled in, or "Block room" with dates and a reason.
- Drag to move, drag the right edge to change nights. On drop the API checks it and the price change is shown before saving. A taken room is refused by name and the booking returns to its place. If the price changed meanwhile, the new price is shown and must be confirmed again.
- **[call]** A booking can move to another room type, as in the mockup. The new type's price is shown and must be confirmed. Owners and managers can choose "Keep the old price" for a free upgrade; front desk cannot. The change API needs a room type and this choice, and both prices go in the history.
- A guest already in the room can change room from tonight, or their leaving date, but not their arrival date.
- **[call]** Bookings with several rooms, and whole-home bookings, appear on each room and are changed with the form, not by dragging.
- On phones there is no dragging. "Change dates or room" does the same.

### New booking

Order: arrival, nights, guests, room type with total price and rooms left, room number (optional), guest name, phone, came by, WhatsApp agreement, payment, price.

- Phone is required, because the engine keeps guests by phone. The mockup made it optional.
- A known phone number offers the saved name. It never changes an old booking's name.
- Owners and managers can change the price or minimum stay. Front desk does not see these. The original and new price are both kept.
- Until payments are built, the only choice is "Confirm booking". "Send a payment link" appears in step 4.

**[call] Add a guest already here.** For a hotel's first day, and for walk-ins after midnight. Staff enter the real arrival date, leaving date and room, and the guest is checked in at once.

- Front desk can go back one night. Owners and managers can go back 30 nights.
- The leaving date must be later than today, or today if the hotel's check-out time has not passed.
- The room must have no other guest or block on any of those nights. It need not be clean, because the guest is already in it.
- Normal prices apply. Owners and managers can change them, as for any booking. The history says it was entered late and by whom.

### Booking panel

- Status, stay, guest, bill, actions and history of changes.
- **Before check-in** list: the room is empty, the room is clean, and later the ID form is complete and money is collected or knowingly left for later.
- **[client, accepted with the mockup]** Check-in is refused until the room is empty and clean. The API enforces this with a new error, `ROOM_NOT_READY`; the button explains what is missing. Marking clean is one tap in the same list.
- The ID form becomes a requirement in Part 5, when the form exists. Until then it is not shown.
- Check-out marks the room for cleaning. Early check-out frees the remaining nights and says so before confirming.
- Until step 4, cancelling says that no payment was taken through EasyBook. From step 4 it shows the refund first. The sum comes from the API, never from the browser.

### Bookings

Tabs: Current and coming, Arriving today, In room, Past and cancelled; "To collect" joins with payments. Search by name, phone or booking number across all dates. 50 at a time. `GET /api/properties/:id/bookings`, with the detail at `GET /api/bookings/:id`.

### Housekeeping

Clean now (rooms with a guest arriving today first), Guest leaving today, Blocked, Ready, Guest staying. Actions: Mark clean, Needs cleaning, Needs repair. **[call]** "Needs repair" marks the room but does not block dates; the screen offers "Block room" to people allowed to. A repair room counts as not ready for check-in.

### Rooms & prices

Not drawn; follows the same patterns.

```
ROOMS & PRICES                          [Add room type]
Deluxe Room · 6 rooms · sleeps 2, up to 3
  Normal ₹4,100   Weekend ₹4,900   Extra adult ₹800
  Rooms 201 202 203 204 205 206                  [Edit]

SPECIAL PRICES   January 2027    [Set price for dates]
Mon 4  Tue 5  Wed 6 ...
4,100  4,100  4,100
```

- Uses the property, unit, listing and price endpoints that exist.
- Prices are entered without GST and say so. A change applies to new bookings only.
- A room that has been booked can be switched off but not deleted. Switching off is refused while it has future bookings, and lists them.

### Guests

A list by name and phone, with past and coming stays. Owners and managers can correct a name. No export and no ID photos in this part.

### Hotel settings

Property details, check-in and check-out times, instant or request booking, payment choice, cancellation rule, GST-registered or not, and time limits. These fields already exist in the API; the address and phone number are new in step 1. Instant or request booking, payment choice and time limits appear in step 4, when they first have an effect.

**[call]** "GST-registered" stays locked until a tax rate is in force, with the words "EasyBook is setting up GST rates". Without a rate the engine refuses every booking for a registered hotel. The API refuses the switch too. A GST-registered hotel should therefore not go live before EasyBook's CA has checked the rates and admin has entered them in step 3. The very first rate may start today; every later one starts tomorrow or after.

## 7. Payments on the hotel side (step 4)

Built with Part 4, after the CA check. **[call, told to the client]** Until then no screen has a "collect" button, a paid amount or a cash total, so nobody records money that is not saved. Bills show the booking total only.

As drawn: collect and check in, check in and collect later, extra charges, collect and check out, Payments & cash. Also:

- "Not received" on a UPI payment releases the room at once and tells the guest **[client, accepted with the mockup]**.
- A wrong entry is reversed with a second entry. Neither is ever deleted.
- **A changed UPI ID or Razorpay account waits for EasyBook's check.** Guests keep paying the old one until admin accepts. The owner sees "Waiting for EasyBook to check", can cancel the change, and gets a WhatsApp message and email about it. If the old one no longer works, the owner can turn that payment method off at once. **[call, told to the client for UPI; extended to Razorpay for the same reason]**

## 8. Admin panel

The rules in the Part 6 plan stay: a separate admin permission, two-step sign-in for every request, a database role that can only read named tables, no guest phones, IDs, message text or keys, and an audit row for every change and every view of an owner or proof.

- Overview: Needs your team, four totals, bookings in the last 14 days, latest admin activity.
- Approvals, Owners, Properties, Bookings, Plans & payments, Messages, Domains, Plugins, Tax rates, Activity log, as drawn. Team is not drawn: a list with Invite and Remove, using the same link method as hotel teams. The last admin cannot be removed.
- **[client, accepted with the mockup]** Approve stays locked until three checks are ticked: the proof shows this owner or property, the address matches, and photos, rooms and prices look real. The ticks are saved with the decision.
- **[client, accepted with the mockup]** Suspending an owner or taking a property offline needs a reason of 10 to 500 characters and the exact name typed in. The API checks both.
- Other changes need a reason. Approving, checking a domain and sending a renewal link do not, but are still logged.
- "Take offline" is the `suspended` status for one property. "Put back" returns it to its earlier status, which is stored when it is taken offline.
- **[call]** Until WhatsApp codes exist (Part 5), admin confirms the owner's phone by calling it, as a fourth tick. For this one purpose the owner's full business number is shown, and the view is logged. After Part 5 the code replaces the call.

### Guests before online payments (from step 3b)

- **[client]** An approved and published hotel shows its photos, prices and a **Call the hotel** button on EasyBook's guest pages. Staff add the booking themselves, as a phone booking.
- **[call]** The button uses the hotel's phone number from setup. The owner's own mobile is never shown, unless the owner enters the same number for the hotel, as a homestay may. Admin rings it during approval. Setup and the publish screen both say that guests will see this number. A hotel without one cannot publish.
- **[call]** Online booking is one switch for the whole service, off until step 4. While it is off, the public booking address refuses new bookings with a new error, `ONLINE_BOOKING_OFF`, and pages show no Book button. Otherwise every online booking would hold a room and then run out unpaid.
- **[call]** Demo hotels show no Call button, because their numbers are not real.
- In step 4 the Book button becomes the main action and the Call button stays beside it.

## 9. Build steps

| Step | What works at the end | Needs |
|---|---|---|
| **1. Start** | Sign-in, first setup, team, rooms and prices, hotel settings, housekeeping | Property API, done on `stays-landing` (commit `fa8912c`) |
| **2. Daily work** | Today, calendar, new booking, booking panel, bookings, guests, live updates | Part 1 Tasks 7 to 10, being built now in another session |
| **3. Admin** | Two-step sign-in, overview, owners, properties, bookings, suspend and restore, tax rates, activity log, admin team | Step 1; Part 6 Tasks 1, 3 and part of 6 |
| **3b. Approvals** | Owner sends a property, admin decides, owner publishes to EasyBook's guest pages, guests call the hotel | Step 3 and photo upload (Part 3 Task 2) |
| **4. Money and the rest** | Payments, invoices, plans, plugins, messages, domains | Parts 3, 4 and 5; Part 6 Tasks 4 to 6 |

- Steps 1 and 2 together are Part 2 of the roadmap. Steps 3, 3b and the admin half of 4 are Part 6 with the changes in section 12.
- **[call]** The first deployment is its own small plan after step 2, when a hotel can really use the app. It covers hosting, real Supabase sign-in and the confirmation and reset emails, tested together. Steps 1 and 2 run on this computer until then.
- Each step gets its own implementation plan, written just before it starts and checked against the code then. The first plan covers step 1 only.
- In step 1, housekeeping shows clean, to clean and repair. Arrivals and guests staying join in step 2.
- Work happens in its own worktree and branch. While another session is changing `apps/api/src/bookings` and `availability`, this work does not edit them. Missing endpoints are added in new files after that work is merged.
- Migrations take the next free number when written.

## 10. New API parts

| For | Endpoint or change | Step |
|---|---|---|
| Who am I | `GET /api/me` | 1 |
| Team | `invitations` table; list, invite, accept, change, remove; permission `team.manage` exists | 1 |
| Contact details | Owner name and mobile; property address, PIN code and phone | 1 |
| Housekeeping privacy | No rates in the property detail; a live stream with room changes only | 1 and 2 |
| GST switch | Refused until a tax rate is in force | 1 |
| Setup | One call that creates numbered units and their room type together | 1 |
| Housekeeping | `GET /api/properties/:id/housekeeping`, without guest details | 1, extended in 2 |
| Today | `GET /api/properties/:id/today` | 2 |
| Bookings | List with tabs and search; detail with units, quote and history | 2 |
| Guests | List, detail, find by phone, correct a name | 2 |
| New booking | Free rooms and prices for staff, also before the property is public | 2 |
| Already here | Staff booking that starts in the past and is checked in at once | 2 |
| Late arrival | Check-in allowed until check-out time on the last day | 2 |
| Room type change | Room type and "keep the old price" in preview and change | 2 |
| Check-in | `ROOM_NOT_READY` when the room is occupied, dirty or in repair | 2 |
| Guest page | Hotel phone number on the public stay page; `ONLINE_BOOKING_OFF` while online booking is off | 3b |
| Cancel | Preview of the refund before cancelling | 4 |
| Account changes | Pending UPI or Razorpay change, accept and refuse | 4 |

## 11. What must be proved by tests

- Each role sees only its screens, and the API refuses the rest even when called directly.
- A person in two businesses never sees one while working in the other. A manager limited to one property cannot open another by changing the address.
- Housekeeping responses contain no guest name, phone or price.
- Those responses include the property detail and the live stream.
- The GST switch is refused with no rate in force. With one, a registered hotel's booking includes the tax.
- A one-night guest is checked in at 00:30 and refused after check-out time.
- A guest already here is entered with the right nights. Front desk is refused beyond one night back, and a night another guest used is refused.
- Moving to another room type charges the new price. Only an owner or manager can keep the old one.
- An invitation works once, expires, and is refused for another email.
- The development sign-in is refused in production mode.
- Two open browsers: a booking made in one appears in the other within a second. With streaming blocked, within 15 seconds.
- Pressing Confirm twice makes one booking.
- Dragging onto a taken room changes nothing. A price that changed between preview and save is shown again.
- Check-in is refused for an occupied or dirty room, then works after both are fixed.
- Late arrivals and overdue guests appear on Today after midnight, India time.
- A hotel owner, and an admin without two-step sign-in, are refused by every `/api/admin` route. The test reads the route list from the app.
- Suspending without a reason or with the wrong name changes nothing. Restoring brings back each property's earlier status.
- While online booking is off, a direct call to the public booking address makes no booking and holds no room.
- The guest page shows the hotel's number, never the separate owner number. A hotel without a number cannot publish.
- A changed UPI ID does not reach guests before admin accepts it.
- The full day (setup, booking, check-in, move, check-out, clean) passes on a phone and a computer, with an automatic accessibility check on every screen.
- With 10,000 bookings, Today, a calendar page and a search each answer within 300 ms for 95% of requests.

## 12. Changes to approved documents

1. **UPI and Razorpay changes wait for admin.** The main design (section 13) let them apply at once with an alert.
2. **Check-in needs an empty, clean room.** The main design did not say this.
3. **Approvals can start before WhatsApp codes**, with a phone call by admin instead.
4. **Part 6 is split.** Owners, properties and suspension come before payments and plans.
5. **The first tax rate may start today.** Part 6 says every rate starts tomorrow or later.
6. **Guests already staying can be entered with their real arrival date**, and late guests checked in after midnight. Part 1 refuses both.
7. **Hotels can be public before online booking works**, with a Call button. The main design assumed online booking from the first day.
8. The admin overview, three approval ticks and typed name are added to Part 6.

The roadmap and the Part 6 plan point here.

## 13. Left to the builder

Component structure, exact routes inside `/app` and `/admin`, query keys, form library, drag implementation, table columns beyond those drawn, error wording in the mockups' tone, and the visual details of screens that are described but not drawn.

## 14. Needed from the client

| What | Before |
|---|---|
| Supabase, hosting and Cloudflare accounts | First deployment, after step 2 |
| CA check of GST rates | The first GST-registered hotel, step 3 |
| CA check of invoices | Step 4 |
| Razorpay test account, Meta approval | Step 4 |
| Names and prices of plans | Step 4 |
