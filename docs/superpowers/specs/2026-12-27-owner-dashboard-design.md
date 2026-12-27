# EasyBook: Full Owner Dashboard

Date: 2026-12-27
Status: **Draft, waiting for the client's approval**

This covers everything a property owner does in EasyBook. It builds on three approved documents and does not repeat them:

- `2026-12-26-easybook-stage-1-design.md` (the "main design")
- `2026-12-26-easybook-additions-design.md` (WhatsApp inbox, reviews, pricing advice)
- `2026-12-27-dashboards-design.md` (the "dashboards design": daily screens, look, roles, admin)

Where they disagree with this document, they win, except for the changes in section 17.

**[client]** = the client said or chose this. **[call]** = chosen by the designer and can be changed.

## 1. Why this exists

**[client]** Owners handle taxis, camps, experiences and business bookings by phone and WhatsApp, and bookings get missed.

So the dashboard's first job is that **no request gets lost**. More things to sell only help if every request for them lands in one place and stays there until someone answers.

**It works if**

- An owner opens one list and sees every unanswered request, from the website, WhatsApp or a phone call.
- A phone call is written down in under 20 seconds, even with half the details.
- A guest who wants a room, a taxi and a safari has one page, one bill and one conversation.
- The owner can see how many requests were lost last month, and why.

**It fails if**

- A request disappears without anyone deciding it should.
- The same vehicle, guide, seat, tent or room is promised twice.
- A small homestay has to look at taxi and agent menus it never uses.
- An agent sees another agent's bookings or prices, or a guest sees the agent's price.

## 2. Goals and limits

**In this design**

- Requests and the shared folder
- Camps, experiences, taxis, group bookings and destination pages
- Travel agents, then companies **[client, in that order]**
- The complete menu, website control, analytics, plugins and automatic plan payments

**Not in this design**

- Businesses with no property, such as a taxi company. **[client]** Anyone can *book* with or without a room, but the seller is still a property owner. The data leaves room for this later.
- Owners passing guests to each other for commission.
- Selling taxis and experiences on EasyBook's own guest pages (`/stays`). **[call]** They appear on the owner's own website first. Camps do appear, because a tent is a stay.
- Live vehicle tracking, driver app, fuel and vehicle accounts.
- Recording or detecting phone calls. EasyBook cannot know about a call nobody writes down.
- Broadcast marketing on WhatsApp.

## 3. Approaches

- **A. A shared folder around each customer's bookings (chosen by the client).** Room bookings keep their approved design. Taxis and experiences get their own booking types. The folder joins them with one status list, one bill and one conversation. Payments and invoices must be designed for the folder before they are built.
- **B. Rebuild bookings so everything is one type.** Tidiest later, but the room booking work would stop and be redone, delaying launch and risking the double-booking protection.
- **C. Separate taxi, camp and experience sections.** First one ready soonest, but several lists and bills, which is how bookings get missed today.

## 4. The complete menu

```
DAILY          Today · Requests · Calendar · Bookings · Guests · Housekeeping
WHAT I SELL    Rooms & prices · Camps · Experiences · Taxis · Destinations
MONEY          Payments & cash · Invoices · Analytics
BUSINESS       Travel agents · Companies
WEBSITE        Pages & design · Domain · Search (SEO)
CONNECT        WhatsApp · Plugins
SETTINGS       Property · Properties · Team · Plan & billing
```

- Camps, Experiences, Taxis, Destinations, Travel agents and Companies are **off until the owner turns them on** in Settings, under "What do you offer?". First setup asks the same question. Turning one off hides its menu and public pages, keeps its data, and is refused while it has future bookings.
- A menu item appears only when its screen works.
- Phone bottom bar: Today, Requests, Calendar, Bookings, More. **[call]** Housekeeping moves into More, except for housekeeping staff, for whom it stays the first screen.
- Look, wording and behaviour follow the dashboards design.

**Who can do what**

| Action | Owner | Manager | Front desk | Housekeeping |
|---|---|---|---|---|
| Requests: see, add, answer, assign | yes | yes | yes | no |
| Give a special price or group price | yes | yes | no | no |
| Confirm a fixed-price taxi trip | yes | yes | yes | no |
| Set the price of any other taxi trip | yes | yes | no | no |
| Set up camps, experiences, taxis, destinations | yes | yes | no | no |
| Assign vehicle, driver or guide | yes | yes | yes | no |
| Website pages and SEO | yes | yes | no | no |
| Domain, plugins, plan, team, WhatsApp connection | yes | no | no | no |
| Approve agents and companies, set their prices and credit | yes | no | no | no |
| Analytics | yes | yes | no | no |

Drivers and guides do not log in. **[call]** They receive a private link for their own trip or session.

## 5. The folder

A folder holds everything one customer wants from one property.

```
Asha K.  +91 98…        2 nights + airport taxi + safari
------------------------------------------------------------
Deluxe Room   10-12 Jan        Confirmed        ₹5,250
Airport taxi  10 Jan, 14:30    Needs your price       -
Jeep safari   11 Jan, 06:00    Confirmed        ₹2,400
------------------------------------------------------------
Total ₹7,650      Paid ₹7,650      To pay ₹0
[Give taxi price]   [Message]   [Add something]   [Close]
```

**Rules**

- Every booking belongs to exactly one folder. Ordinary website, walk-in and phone room bookings get one automatically, so staff see no extra step.
- A folder belongs to one property, because bills, tax details, staff access and the website all belong to a property. **[call]** Someone booking at two of the owner's properties has two folders.
- **[call]** One exception: a WhatsApp chat on a number shared by several properties can wait under "Which property?". Staff of any of those properties see it, and choose one before adding an item.
- An item is one of: **stay** (a room or tent, using the existing `bookings` record), **experience**, **trip**, or a **note** ("wants a cake"), which has no price or date check.
- **[call]** An incomplete request is a **wish**: what they want, with any dates and people known. It holds nothing and has no price. It becomes a real stay, experience or trip when staff fill in the rest. The room booking engine therefore never sees half-filled bookings, and needs no change for them.
- Each item has its own state, using the names in the main design (`requested`, `awaiting_payment`, `confirmed`, and the endings). Stays also use `checked_in` and `checked_out`; experiences and trips use `done`.
- The folder's own label is worked out from its items and is never typed in: **Needs your answer**, **Waiting for customer**, **Confirmed**, **Finished**, **Closed**. If several apply, the first in this order wins.
- The customer's name and phone are kept on the folder. **[call]** They become a saved guest when the first real booking, hold or website booking request is made, as the engine already does. Folders that only ever held wishes and notes are deleted 180 days after closing; analytics keeps only counts. Folders with a real booking, even an expired one, are kept like other bookings.
- A repeat request from the same phone while a folder is still open is offered as an addition to it. Staff decide; nothing merges by itself.

**Customer's page.** The private booking link from the main design (`/b/...`) shows the whole folder: every item, the bill, payments, documents and cancellation for each item.

**Several items at once.** Items that confirm instantly are held together: all are held or none. If one is taken, the page says which. An item that needs the owner (a taxi) never delays the others: the guest pays for the room now, and the taxi is added to the bill when priced and accepted.

**One bill.** Payments, refunds and invoices attach to the folder, and each amount is linked to its item.

- Each item keeps its own cancellation rule and tax category. Cancelling one item refunds only that item.
- **[client]** Taxis and experiences are free to cancel until 24 hours before the start. After that, or if the customer does not come, the owner keeps a percentage they set for each one, 100% unless changed. The guest sees the rule before paying. If the owner cancels, the refund is always full. If less was paid than the owner may keep, the owner keeps what was paid. Rooms and tents keep their approved rule.
- A deposit is set per item type. The amount due now is the sum.
- **[call]** At check-out, the final invoice covers everything finished so far. Anything that finishes later, such as a safari the next day, gets its own invoice when it is done. Without a stay, the invoice comes when the item is done. A folder can therefore have several invoices but always one running bill. An issued invoice is never changed. A CA must confirm this, and the tax treatment of taxis, experiences and packages, before the invoice part is built.

## 6. Requests

The main list, and the answer to missed bookings.

```
REQUESTS     Needs your answer 4 · Waiting 7 · All         [+ Phone call]
------------------------------------------------------------------------
! 2 h   Ravi M.     Taxi, Kochi airport, Fri 14:30      Phone     [Give price]
  18 m  Asha K.     Room 10-12 Jan, 2 people            WhatsApp  [Reply]
  5 m   GreenTrips  8 rooms + safari, 20 Jan            Agent     [Make offer]
```

**How a request arrives**

| From | What happens |
|---|---|
| Website booking that needs approval | A folder with the item filled in |
| "Ask us" form on the website | A folder with the message; name and phone are required. **[call]** No WhatsApp code, but with a bot check and a limit per phone and visitor |
| Taxi or group form on the website | A folder with the details. **[call]** Needs a WhatsApp code, as room requests do |
| Phone call or walk-in | Staff press **+ Phone call**: phone or name, what they want, when. Only one contact detail and one line are required |
| WhatsApp, once the owner's number is connected | A chat from a possible guest opens a folder by itself. Dates and guests that EasyBook understood are filled in |
| Agent or company | From their own page (sections 11 and 12) |

**WhatsApp rules.** The approved privacy rules stay: saved contacts without a booking and personal messages are never stored and never make a folder. EasyBook's automatic replies still answer only room questions. Anything about taxis, experiences, camps or groups goes to a person, in a folder. If an automatic reply fully answered the guest, the folder waits for the customer instead of the owner.

**When something needs an answer**

- It starts when a request arrives, a customer writes, or a chosen reminder time comes.
- It ends only when someone confirms, prices, makes an offer, declines, replies, sets a "Remind me" time, presses **No answer needed** (for "Thanks, see you"), or closes it with a reason.
- Opening or reading it changes nothing.
- **[call]** Only a folder with nothing held, confirmed or in progress can be closed. Confirmed items must be cancelled first, with the refund shown. Close never cancels anything by itself.
- **[call]** A website booking request no longer ends after 12 hours. The guest is then told "The hotel has not replied yet" with its phone number, and can withdraw. The request stays in the list until someone answers or the date passes. It never blocked the room.
- **[call]** If a customer does not pay in time for something already approved or priced, the hold ends as before and the folder returns to "Needs your answer" as **Did not pay**, so staff can call them.
- A new message goes to the customer's most recently active open folder. Staff can move it to another.
- Closing asks for one reason: too expensive, no space, no reply from customer, changed plans, not a real request, or other.
- If the wanted date passes with no answer, it moves to **Missed**, stays visible for 30 days and counts as missed in analytics.

**Reminders [call]**

- After 15 minutes, 1 hour, then every 2 hours, between 07:00 and 22:00 India time. A request arriving at night is first in the morning reminder. The owner can change these times.
- They go to the person the folder is assigned to, otherwise to the owner and managers. After 1 hour the owner always gets them.
- Shown on screen and sent by email from the start, and by WhatsApp from EasyBook's number once Part 5 exists. Several waiting requests are combined into one message.

**From chat to booking.** The WhatsApp screen shows the chat beside the folder. Staff add a room, taxi or experience there with dates and phone already filled in, and send the price or booking link as a reply. This is the WACRM inbox, rebuilt inside EasyBook as already approved, with one login.

- Outside WhatsApp's 24-hour reply window, only an approved message template can be sent. The screen says so and offers it.
- Before the owner's number is connected, **Message** opens WhatsApp on the staff member's own device with the text ready. EasyBook cannot see replies sent there, so staff mark it answered.

## 7. Camps

A tent is a room in every rule: nights, clashes, prices, check-in, cleaning and calendar sync.

- `camp` becomes a property type. A hotel can also have tents beside its rooms.
- Extra details: tent or own tent pitch, beds, shared or private bathroom, power, meals included, season dates.
- **[call]** Outside the season, tents cannot be booked and the page shows when they open.
- **[call]** Prices can be shown per tent or per person. Per person needs a weekend price for each person, which the price rules do not have yet, so it is added here.
- Confirmed instantly by default. The owner can require approval.
- A trek or camp with fixed departure dates and a guide is an **experience that lasts several days**, not a camp.

## 8. Experiences

For a safari, trek, class, tour or meal with a start time.

**The owner sets:** name, photos, description, meeting point, length (from 30 minutes to 14 days), smallest and largest group, minimum age, what to bring, price per adult and child or one price for a private group, booking cut-off, share kept after a late cancellation, and a weekly timetable with extra or cancelled dates.

- Each start time is a **session** with a number of seats. Seats are counted inside a database lock, so the last seat cannot be sold twice.
- A **private group** takes the whole session, and only if nobody else has booked it.
- A **guide** can be named for a session. The same guide cannot be on two sessions that overlap. **[call]** Guides belong to the business, like vehicles (section 9).
- If a session has too few people at the cut-off, Today asks the owner to run it or cancel it. Cancelling gives everyone a full refund. **[call]** Nothing is cancelled automatically.
- Confirmed instantly by default. The owner can require approval.
- Session screen: people, phones, paid or not, arrived or not, and a printable list.
- **[call]** Adventure activities ask the owner to state that they hold the needed permits and insurance. A lawyer should confirm the wording.

## 9. Taxis

**The owner sets:** vehicles (name, number plate, seats, luggage, AC, photo), drivers (name, phone), and fixed-price trips such as "Kochi airport, ₹1,800".

**The guest gives:** one way, return or full day; pick-up and drop place; date and time; people and luggage. They can also choose a fixed-price trip.

- **[client accepted]** The owner always confirms, because price and vehicle depend on the trip. A fixed-price trip shows its price first but still waits for confirmation.
- To confirm, staff choose a vehicle, a finish time and a price. **[client]** Front desk can do this only for fixed-price trips, at the set price. For any other trip they fill in the details and the request goes to the owner and managers for a price. Driver can be added later. The customer gets the price and accepts and pays, or pays the driver if the owner allows it.
- **[call]** Vehicles and drivers belong to the business and are switched on for chosen properties, so one car shared by two homestays is entered once and cannot be promised twice. Staff of the other property see only that it is busy.
- A vehicle or driver cannot have two trips that overlap, including travel time back. **[call]** 30 minutes between trips by default, set per vehicle. The database refuses an overlap.
- The vehicle is held while the customer decides: 2 hours by default, and never past one hour before pick-up. A trip starting sooner than that is confirmed by staff at once.
- The day before, or at once for later bookings, the customer gets the driver's name, phone and number plate. The driver gets a private link with time, place, customer name and phone, and buttons **Picked up** and **Finished**. The link stops working one day after the trip.
- A trip still without a driver 12 hours before pick-up appears on Today.
- **[call]** Each vehicle needs a statement that it has a commercial permit. Private cars may not legally carry paying passengers, so a lawyer should confirm the wording.

## 10. Group bookings

For weddings, school trips, offsites and families.

1. A group request has dates, number of people, what they need and a budget if known. The website form asks this when someone wants more rooms than one booking allows, or chooses "Group".
2. The owner or manager builds an **offer**: rooms, tents, sessions, trips and extra lines such as food, with normal prices filled in. They can type a lower total. **[call]** The typed amount is exactly what the customer pays, with tax included. EasyBook spreads the reduction over the items in proportion and works out the tax inside each.
3. Sending the offer **holds everything together**, or says which item is not free. Default 24 hours; the owner can choose up to 7 days, or send it without holding.
4. The customer opens the offer, accepts and pays the deposit. Then everything is confirmed.
5. The owner sets a date for final numbers. Until then rooms and seats can be reduced without charge, down to the smallest number agreed in the offer.
6. **[call]** After the final-numbers date, each item's own cancellation rule applies.
7. A guest list can be typed or pasted, and rooms assigned from it. Check-in works for each room or for the whole group.

An expired offer releases everything and returns to **Needs your answer**, so a big booking is not quietly lost. A changed offer replaces the old one, and only the newest can be accepted.

## 11. Travel agents

**[client]** The first kind of business customer. **[call]** They pay a special agent price. EasyBook records no commission, so the owner never owes the agent.

- The owner invites an agent, or an agent applies on the owner's website. The owner approves, chooses which properties and items they see, and sets their price: a percentage off, with fixed prices for chosen items.
- The agent has a private page showing what is free at agent prices. **[call]** They sign in with a WhatsApp code to their approved number. The link alone opens nothing. Until Part 5 exists, this step waits.
- An agent can hold, book and pay, ask for a taxi price or a group offer, and see and cancel only their own bookings.
- **[call]** Each group of travellers has its own folder. The agent is the customer; the traveller is the guest. Agent bookings may have a guest without a phone, and such guests are never matched to each other. The check-in form then goes to the agent to pass on.
- The agent gives the traveller's name, and a phone number if they wish. **[call]** Messages go to the agent unless they ask for the traveller to get them.
- Anything the traveller sees leaves out prices. The agent's invoice is in the agent's name.
- **[call]** Agents pay like guests: in full or a deposit. No credit for agents in the first version.
- Removing an agent stops access at once and keeps their existing bookings.
- "Tonight's offer" and agent prices do not add together. The agent gets the lower one.

## 12. Companies

After agents. Uses the same accounts, prices and sign-in, plus:

- Company name, GSTIN and billing address on invoices, and several people allowed to book.
- **Pay later**, which the owner turns on for each company with a credit limit and number of days to pay. A booking over the limit goes to Requests for the owner to decide.
- **Money owed** screen: each company's unpaid invoices, oldest first, with days late. Record a payment against one or several invoices.
- A monthly statement as a PDF, sent by email. **[call]** Each stay keeps its own tax invoice; the statement only lists them. A CA must confirm.
- Reminders before and after the due date. EasyBook never blocks a company by itself except at the credit limit.

## 13. Website

**[client]** The owner controls the whole site from the dashboard. The approved editor (Part 3) stays: templates, colours, fonts, logo, photos, text, section order, preview, publish, own domain.

**Added**

- **Pages:** Home, Rooms, Camps, Experiences, Taxis, Destinations, Groups and Contact. Pages follow what the owner offers. Each can be hidden, renamed and reordered in the site's menu.
- **New sections for Home:** camps, experiences, taxis, destinations, group enquiry, "Ask us" form, and a notice bar with start and end dates.
- **Destination pages:** a place, its photos, text and things to see, with the owner's stays, experiences and fixed-price trips chosen for it. Nothing is booked on it directly. **[call]** Owners write their own text; EasyBook's town guides are not copied, because repeated text harms search results.
- **Version history:** see the last 20 published versions and go back to one.
- **WhatsApp button** on every page, opening a chat with the owner's number.
- **[call]** Still no custom code, HTML or scripts from owners.

**Search (SEO) screen**

- Title, description and share picture for each page, with a preview of the Google result and a warning when text is too long or missing.
- Hide a page from search. Changing a page's address keeps the old one working.
- Google Search Console code. Sitemap and structured data are automatic, including for experiences.
- A short checklist: missing descriptions, photos without a description, no own domain, very little text. No invented scores and no promised rankings.

**Domain screen.** As planned in Part 3: add, copy the record, see the state in plain words, remove. EasyBook does not sell domains.

## 14. Analytics

Every number opens the list behind it. Each shows the same period before it. If there is too little data, it says so.

| Question | Shown |
|---|---|
| Are we missing requests? | Received, answered, median time to first answer, missed, closed by reason; by source and item type |
| What earns money? | Booked and received, by rooms, camps, experiences, taxis and groups; by source |
| How full are we? | Rooms and tents sold, seats sold, days each vehicle worked |
| Does the website work? | Visits, searches, bookings started and paid; searches that found nothing |
| Who brings business? | Agents and companies by bookings and amount |

- **Booked** counts by booking date and leaves out cancelled items. **Received** counts by payment date minus refunds. Both words are explained on screen. Tax is shown separately.
- Website counting uses no advertising cookies and stores no names, phones or IP addresses.
- **[call]** Download as CSV for the owner only. It holds totals, not guest details.
- This replaces the short Reports list in the main design. Occupancy, revenue, pending payments and daily cash are all still here or in Payments & cash.

## 15. Plugins, plan and settings

**Plugins.** One screen of cards: what it does, connected or not, last problem, connect, test, disconnect. First: Razorpay, UPI QR, WhatsApp, calendar sync, then ChatGPT. **[call]** Google Analytics and Meta Pixel can follow by entering an ID only, loaded after the visitor agrees.

**Plan & billing**

- **[call, told to the client]** Plans can renew automatically through Razorpay, by UPI AutoPay or card. This changes the earlier decision to use payment links only. **Payment links stay** for owners who prefer them, or when automatic payment fails.
- The screen shows plan, next payment date and amount, what is used, invoices from EasyBook, change plan, turn automatic payment on or off, and cancel.
- The owner is told the amount before each charge. After a failed charge the owner is told, it is tried again as Razorpay allows, and a payment link is sent. The existing 7-day grace period applies.
- A verified payment extends the plan exactly once, whether automatic or by link. Turning on automatic payment cancels any open link.
- Changing plan keeps the approved rules. If the new price needs the owner's permission again, the screen asks before changing.
- Cancelling stops the next charge; the plan runs to its paid end date.
- Current Razorpay and RBI rules on limits and notice are checked when this is planned.
- **[call]** Tents count toward the room limit. Admin sets for each plan whether experiences, taxis, agents and companies are included, and how many vehicles and experiences.

**Settings**

| Page | Holds |
|---|---|
| What do you offer? | Switches for camps, experiences, taxis, destinations, agents, companies |
| Property | As in the dashboards design, plus deposits and cancellation for each item type |
| Properties | List, add another, each one's approval state |
| Requests | Reminder times, who gets them |
| Payments and tax | Razorpay, UPI, tax details, tax categories |
| Team | As approved |
| Plan & billing | Above |

**Today and Calendar** gain the new items. Today adds **Trips today** and **Experiences today** in time order after Leaving, and Requests fill "Needs your answer". Calendar gets three views: Rooms and tents, Experiences, Vehicles.

**Admin side.** **[call]** The first time an owner publishes taxis or experiences, EasyBook checks them once, including the permit statement. Later additions need no check. Admin sees counts of folders and items, never customer details or messages.

## 16. Build order

Each step gets its own plan, checked against the code just before it starts.

| Step | What works at the end | Needs |
|---|---|---|
| Already planned | Daily screens, rooms, team (dashboards steps 1 and 2) | In progress |
| **D1. Requests and folder** | Folder for every booking, requests list, phone entry, reminders on screen and by email, request numbers in Analytics | Dashboards step 2. **Before Part 4** |
| Already planned | Website (Part 3), payments (Part 4, now per folder), WhatsApp messages (5), plans (6, now with automatic payment), sync and launch (7), WhatsApp inbox (8, now opens folders) | See roadmap |
| **D2. Camps** | Tents sold on the website and at the desk | Parts 3 and 4 |
| **D3. Experiences** | Sessions, seats, guides | D2 |
| **D4. Taxis** | Vehicles, trips, driver link | D3, Part 5 |
| **D5. Groups** | Offers, joint holds, guest lists | D2 to D4 |
| **D6. Travel agents** | Agent page and prices | D5, Part 5 |
| **D7. Companies** | Pay later, money owed, statements | D6, CA check |

- **[call]** EasyBook launches with rooms, Requests, website, payments and WhatsApp messages. The WhatsApp inbox comes next, because missed WhatsApp requests are the main problem.
- **[client]** D2 to D7 follow the inbox. Guest reviews, pricing advice and the ChatGPT connection come after D7.
- Extra website pages, SEO and destination pages belong to Part 3, except pages for things not yet built, which come with their step.
- Analytics grows with each step. D1 has requests, Part 7 has rooms, money and website, and each later step adds its own.
- D1 does not touch the double-booking rules. It adds a folder link to `bookings` and fills it for existing ones.

## 17. Changes to approved documents

1. **Payments and invoices belong to the folder, not one booking.** In the roadmap's engine table, `paidPaise` and `documentUrl` take a folder. Part 4 has not been written yet.
2. **Plans can renew automatically.** Part 6 Task 5 gains this; payment links remain.
3. **The phone bottom bar** has Requests in place of Housekeeping.
4. **"Needs your answer" starts in D1**, not step 4, because requests exist before payments. Room requests stay open past 12 hours instead of expiring (section 6), which changes Part 1 Task 8's expiry for `requested` only.
5. **The WhatsApp inbox opens folders** for possible guests. Its privacy rules do not change.
6. **Property types gain `camp`**, and booking sources gain `whatsapp`, `agent` and `company`.
7. **Reports becomes Analytics.**
8. **Later items get their own invoice.** The final invoice at check-out covers what is finished by then.
9. **A guest record may have no phone**, only for agent bookings.
10. Website content gains pages and more section types.
11. **Reviews, pricing advice and ChatGPT move after D7.** Before, they came straight after the WhatsApp inbox.

After approval, the roadmap is updated to match.

## 18. What must be proved by tests

- 50 people trying for the last seat, vehicle time or tent: exactly one succeeds.
- A room, a session and a private group held together: if one is taken, none is held.
- A request stays in "Needs your answer" after being opened by three people, and leaves only by the listed actions.
- A request arriving at 23:00 is in the 07:00 reminder. A request answered at 14 minutes sends none.
- A room request not answered for 13 hours is still in the list, and the guest has been told.
- "No answer needed" stops reminders. Close is refused while anything is confirmed.
- One vehicle used by two properties cannot be booked by both for the same time.
- A phone call with only a number and one line is saved.
- A saved WhatsApp contact without a booking makes no folder and leaves no text anywhere.
- Front desk calling the API directly cannot set a price for a trip without a fixed price.
- An experience cancelled 25 hours before is refunded in full; at 23 hours with a 50% share, half is refunded.
- Cancelling the taxi in a paid folder refunds only the taxi. The folder's total always equals the sum of its items.
- Every existing booking has exactly one folder after the change, and its price is unchanged.
- A lowered group price adds up to the exact paisa after being spread over items.
- Only the newest offer can be accepted, once, even when tapped twice.
- One agent cannot see another's bookings, prices or name. A removed agent is refused on the next request. A traveller's page has no price.
- A company at its credit limit cannot book without the owner.
- An automatic charge and a payment link paid at the same time extend the plan once, and the extra payment is flagged for refund.
- Turning off an item type with future bookings is refused.
- A driver's link shows one trip and stops after a day.
- One owner cannot reach another's folders, vehicles, sessions, offers or partners through any address.
- Requests with 5,000 folders opens within 300 ms for 95% of requests.
- Every screen works at 360px, by keyboard, and passes the accessibility check.

## 19. Left to the builder

Table and column names, API paths, how overlaps are enforced in the database, component structure, chart types, exact wording in the approved tone, and visual details of screens sketched here.

## 20. Needed from the client

| What | Before |
|---|---|
| CA: invoice timing for a folder; tax on taxis, experiences, packages; monthly statements | Part 4, and D7 |
| Lawyer: taxi permit and adventure activity wording, terms for groups and agents | D3, D4 |
| Razorpay: automatic payments switched on for EasyBook's account | Part 6 |
| Meta: message templates for offers, driver details and reminders | Part 5, D4, D5 |
| Which plans include experiences, taxis, agents and companies | Part 6 |
