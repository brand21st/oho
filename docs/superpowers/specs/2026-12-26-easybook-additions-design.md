# EasyBook: Additions to the Stage 1 Design

Date: 2026-12-26
Status: **Approved by the client on 2026-12-26 (sections A, B, C and D)**

This adds to `2026-12-26-easybook-stage-1-design.md` (the "main design"). It records what the client asked for in later chats. If the two disagree, the main design wins, except where an approved section here says otherwise.

**[client]** = the client said this. **[call]** = chosen by the designer and can be changed.

## A. WhatsApp replies and inbox on the owner's own number

**Why.** [client] Guests ask for room prices and availability all day, and owners type the answers by hand.

**What it does.** [client] EasyBook answers from the live calendar and sends a booking link. It does not complete the booking inside the chat.

```
Guest:    Room available 10 to 12 Jan? 2 people
EasyBook: Yes! Deluxe Room is free, 10-12 Jan.
          2 nights: ₹5,250 total with tax
          Book here: [link, dates and guests filled in]
```

**Rules [call]**

- Missing dates or guest count: ask for them, at most twice, then alert the owner.
- Dates full: offer other rooms, then the nearest free dates within 7 days either side.
- Bargaining, complaints, existing bookings, voice notes, images or unclear messages from possible guests: stop and alert the owner. It never offers a discount.
- When the owner or staff reply, from EasyBook or their phone, automatic replies pause in that chat for 12 hours. Staff can resume them sooner.
- AI only reads the message and extracts intent, dates and guest count. EasyBook's own code works out availability and price and writes the reply, so AI cannot invent a price.
- The AI receives message text only: no guest name, number or booking details. Phone numbers and emails inside the text are removed first.
- Guests may write in any language. Replies are in English at first, matching the main design.
- One number can serve several properties of the same owner. If so, EasyBook asks which property.

**Where the code comes from.** [client] Use [ArnasDon/wacrm](https://github.com/ArnasDon/wacrm) inside EasyBook. The GitHub version (commit `d5b642f`) is the main source because it has the newest security fixes. It has no "keep your phone app" signup, so that part comes from the client's own copy, `D:\WACRM` (commit `a971c81`), which started from the same repo.

**Approach.** [client] Merge WACRM into EasyBook. [call] Copy its Meta API client, signature check, signup and message handling into EasyBook, and rebuild its inbox on EasyBook's API. It becomes part of EasyBook, with one login, one guest list and one database, and does not run as a second app. Leave out pipelines, broadcasts, automation builder, calling, voice, catalogue and Shopify.

WACRM is MIT licensed. Its copyright notice stays with the copied code.

**Limits to tell owners**

- Meta must approve EasyBook for this signup before owners can connect.
- Each number gets 1,000 free service messages a month; Meta charges from the 1,001st. The owner's Meta account pays. **Without a payment method, Meta stops delivering replies once the free ones are used.** Replies typed in the phone app are free. Meta's rates change on 1 January 2027 and can change each quarter.
- After connecting, broadcast lists in the phone app become read-only, and disappearing and view-once messages turn off in one-to-one chats. Group chats do not sync.
- The link can drop if the owner's phone stays inactive for about 14 days.

**Facts the build must handle** (checked in Meta's documentation on 2026-12-26)

- A message can arrive as `unsupported` with error 131060 and no readable text. It is shown in the inbox and the owner is alerted. WACRM does not handle this.
- Meta may identify a guest by a user ID without a phone number.
- Meta's pages did not confirm that Indian numbers can keep the phone app. One real +91 number is tested before the rest of Part 8 is built.

**Four additions** (approved by the client on 2026-12-26)

1. **Plain "Hi":** a number not in the owner's contacts gets a short greeting asking for dates and guests.
2. **Personal chats:** stay silent, with no alert, for saved contacts and messages clearly not about booking. This needs Meta's contact sync, so EasyBook would store only a scrambled form of each saved number, never names. Downside: a returning guest saved as a contact gets no automatic reply.
3. **ID photos sent in chat:** store privately, open through short-lived links, delete after 30 days, and send the guest the check-in form. The owner's phone keeps its own copy, which EasyBook cannot delete.
4. **Usage display:** show how many of the 1,000 free messages are used, and warn about a missing payment method.

**Details of these additions [call]**

- Contact names are dropped on arrival and never stored.
- Messages with a saved contact who has no booking are not stored or shown to staff, because they are likely private. If the contact has a booking, the chat appears in the inbox without automatic replies.
- Automatic replies cannot be turned on until the saved contacts have arrived.
- Every image or PDF from a possible guest is treated as private, because EasyBook does not use AI to look for IDs. Videos and voice notes are not downloaded.

**This fails if** a reply states a price or free room that the booking page does not also show at that moment.

## B. Verified guest reviews

**Why.** [client] New guests should trust the property and book directly.

- [client] After check-out, the guest receives a review link on WhatsApp. The review appears on the property's website, and the owner can reply publicly.
- [call] 1 to 5 stars plus an optional comment of up to 1,000 characters. No login.
- [call] One review per booking, only after check-out, within 60 days. Cancelled bookings and no-shows cannot review.
- [call] Shows first name, month of stay, "Verified stay" and the owner's reply.
- [call] **Every review, good or bad, goes live 48 hours after it is written.** The owner is alerted and can prepare a reply.
- [call] The owner can report a review for abuse, false claims or private details. Only EasyBook admin can remove one. A low rating is not a reason.
- [call] A property without reviews shows no rating.
- The review message needs Meta approval. Guests who did not agree to WhatsApp messages do not get one.

## C. Pricing advice

**Why.** [client] AI should help owners get more bookings and revenue. [client] Pricing comes first; growth tips and marketing come later.

```
Sat 9 Jan · Deluxe Room
7 of 8 rooms booked. Usually 4 are by this point.
Suggested price: ₹2,500 → ₹2,800
[Apply]  [Change price]  [Ignore]
```

- [call] **Fixed rules calculate the price. AI only explains it in plain words.** If AI is unavailable, a standard sentence is shown.
- [call] Inputs: rooms sold, days left, weekday, a holiday list kept by admin, past bookings, and searches that found no room.
- [call] The owner sets a lowest and highest price for each room type. One suggestion changes a price by at most 15%.
- [call] Nothing changes until the owner or a manager taps Apply. Existing bookings keep their price.
- [client, 2026-12-27] An accepted price cut may appear on the stays page as "Tonight's offer". The owner is told this before tapping Apply.
- [call] If there is too little information, there is no suggestion.
- [call] Every suggestion and its result is saved. No promise of extra revenue is ever made.
- No guest names, numbers or IDs go to the AI.

**Needed early:** the website must record searches that found no room, without personal details, from its first launch. Part 3 does this. Daily room counts are also saved from launch, because they cannot be recovered later. Part 7 does this.

## D. EasyBook's own landing page

The main design mentions "EasyBook's own site" without describing it.

- [client] A fast landing page is needed.
- [call] It lives in the `web` app on EasyBook's main domain. Its one goal is owner sign-up.
- [call] Order: headline and sign-up, a real product screen, how it works in three steps, website templates, PMS, WhatsApp, commission calculator, plans, questions, sign-up.
- [call] The calculator uses only numbers the visitor enters. The page has no invented customer numbers, reviews or logos.
- [call] A feature appears only once it is live. Plans come from admin; until then the page shows "14-day free trial".
- It meets the same speed targets as owner websites and has an original look.
- The AI landing page builder for owners stays in stage 4. The sections built in Part 3 are what it will generate.

## Approval record

1. WhatsApp: **approved on 2026-12-26.**
2. Reviews, published after 48 hours: **approved on 2026-12-26.**
3. Pricing advice, calculated by fixed rules: **approved on 2026-12-26.** The exact percentages are in the Part 10 plan.
4. EasyBook's landing page: **approved on 2026-12-26.**
5. [call] EasyBook launches without A, B and C, then adds them in that order.
