# EasyBook Stage 1 Roadmap

Spec: `docs/superpowers/specs/2026-12-26-easybook-stage-1-design.md`

Stage 1 is several connected systems, so it is built as seven parts. Each part works and can be tested on its own. Each gets a detailed plan just before it is built, using what the previous part taught us.

| Part | What works at the end | Spec sections | Needs |
|---|---|---|---|
| **1. Booking core** | API with tenants, rooms, prices, live availability, holds, requests, staff bookings and live events. Proven not to double-book. | 5 to 8, 14 | Nothing |
| **2. PMS web app** | Owners sign up, manage rooms, use the drag calendar, check guests in and out, housekeeping, team roles, guest bills. First deployment to a Coolify test environment. | 13 (PMS), 19 | Part 1; hosting accounts |
| **3. Owner websites** | Three templates, gallery, photo processing, booking flow, subdomains and own domains, page caching. | 13 (guest), 15 | Part 1 |
| **4. Payments and invoices** | Plugin contract, Razorpay, UPI QR, cash, refunds, GST invoices and PDFs. | 9, 10, 16 | Parts 2 and 3; CA review |
| **5. WhatsApp and check-in** | Codes, booking messages, payment links, invoices, check-in form, private ID storage. | 11, 12 | Part 4; Meta approval |
| **6. Admin and plans** | Approval queue, plugin switches, plans, renewal links, tax rates, audit log. | 13 (admin), 18 | Parts 4 and 5 |
| **7. Calendar sync and launch** | iCal sync, reports, load tests, backups and restore rehearsal, monitoring, full journey tests. | 15, 17, 19 to 21 | Parts 1 to 6 |

Parts 2 and 3 both build on Part 1 and do not depend on each other.

## Guest listing page, moved forward from stage 3

[Plan](2026-12-26-stays-landing-and-seed.md), built on branch `stays-landing`. It changes other parts:

- `/` is now the guest listing page. EasyBook's page for owners (Part 3) moves to `/for-hotels`.
- Part 1 Task 5 (database) is done. The API app, settings, errors and health check from Task 6 are done too; check the code before starting the rest of Task 6.
- `0003_stays.sql` is taken, so Part 3's migration becomes `0004`. It extends the `property_photos` table that already exists.
- `pnpm dev` starts everything locally and `pnpm seed` adds 24 demo stays.

## Client tasks to start now

| Task | Needed by |
|---|---|
| Hostinger KVM 2, Supabase, Cloudflare and GitHub accounts | Part 2 |
| Trademark and domain check for "EasyBook" | Part 3 |
| CA confirms GST rates, invoice format, numbering and timing | Part 4 |
| Razorpay test account, then live account for subscriptions | Part 4 |
| Meta business verification and WhatsApp number | Part 5 |
| Legal advice on guest ID storage and privacy wording | Part 5 |
