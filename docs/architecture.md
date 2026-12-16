# CronTicket — Architecture Proposal

Status: **Decisions settled (2026-12-01)**. Phases 1–3 code complete and running against Supabase and Upstash.

Source of requirements: [`prompt.txt`](../prompt.txt). Engineering standards: [`Claude engineering-handbook/`](../Claude%20engineering-handbook/CLAUDE.md).

---

## 0. Decisions that differ from the handbook or need a call

| # | Topic | Proposal | Why |
|---|---|---|---|
| 1 | ORM | **Drizzle**, not Prisma (handbook default) | The spec names Drizzle. Migrations are generated with `drizzle-kit` and committed. |
| 2 | Email | **Resend**, behind `lib/email` | The spec names Resend. The handbook prefers Brevo/SES for production. The adapter makes a later swap a one-folder change. |
| 3 | Background jobs | **Upstash QStash** (new). *Approved.* | It's needed for delayed reservation release, webhook processing and email. It comes from the same vendor as Redis and needs no always-on worker on Vercel. |
| 4 | Scanner Staff | **Event-scoped assignment**, not a global role | Scanner rights must be per event. A global `SCANNER` role could scan any event. |
| 5 | Recurring events | A **series of individual events**: "repeat weekly × 8" creates 8 linked event pages. *Decided.* | Each date gets its own inventory, attendees and payouts. A single event with many occurrences doubles the inventory complexity. |
| 6 | Currency | **NGN only in v1**. Every amount still stores its `currency` | Paystack's USD/GHS support depends on the merchant account, and Paystack does not support GBP. Enable others once confirmed. |
| 7 | Fees | **Commission 4.5% + ₦100 per paid ticket unit; the organizer chooses per event who pays it** (added at checkout, or taken from their share). The buyer always pays Paystack's processing fee, at cost. Free tickets carry no fees. The admin sets both commission numbers. *Decided 2026-12-09; rate lowered from 5% the same day* (replaces "buyer always pays"). | Matches the Nigerian market and slightly undercuts it (Jetron: 5% + ₦100, organizer's choice). Charging processing at cost keeps us cheaper than competitors that pad it. |
| 8 | Settlement | Organizers **request a payout any time** for their available balance and are **paid the next business day**. A sale becomes available the next business day after payment, once Paystack has settled it to us. *Decided 2026-12-09* (replaces "1 day after the event"). | Organizers want their money before the event. The risk (a cancellation after the money has left) is covered in Phase 6/8: payouts only for verified organizers, admin approval of each payout, and a negative balance recovered from future sales. |
| 8a | Refund policy | **The organizer picks one per event**: "No refunds" (unless cancelled) or "Refunds up to 7 days before the event". Fees are never refunded; a cancelled event always refunds the ticket price. The policy is shown before payment and snapshotted onto the order. *Decided 2026-12-09.* | Buyers see the rule before paying; an organizer can't change it for tickets already sold. |
| 9 | SMS / WhatsApp / Push | **Deferred** until after Phase 10. Email + in-app ship first. *Approved.* | The provider is undecided (Termii is a common Nigerian choice for SMS + WhatsApp). The notification service has a channel interface, so adding one is additive. |
| 10 | Spec's `Transaction` model | **Merged into `ledger_entries`** | A separate transactions table would duplicate the ledger. The admin "Transactions" page reads payments, refunds and payouts. |
| 11 | Motion | **No animation library.** CSS keyframes for entrances, one shared `IntersectionObserver` (`RevealObserver`, `data-reveal`) for scroll reveals, CSS scroll timelines for the header and event-cover parallax, React `<ViewTransition>` in each area's `template.tsx` for route fades. All styles live in `src/app/motion.css`. The scanner, checkout and payment forms get no reveals. *Decided 2026-12-16.* | GSAP + ScrollTrigger would add ~30 KB of JS to every page for effects the platform does natively, on mostly mobile traffic over slow networks. Entrances run before hydration, and reduced motion turns everything off. |

---

## 1. Project folder structure

The structure is feature-first, as in handbook §02. `app/` only handles routing. Domain rules live in `features/`. `lib/` holds adapters around external services.

```
CronTicket/
├─ CLAUDE.md                      # copied from the handbook, stack table updated (Drizzle)
├─ .claude/handbook/              # moved from "Claude engineering-handbook/"
├─ docs/
│  ├─ architecture.md             # this file
│  └─ api.md                      # route handler reference (Phase 1 onward)
├─ drizzle/                       # generated SQL migrations (committed)
├─ drizzle.config.ts
├─ public/
│  └─ embed.js                    # CronTicket Embed loader script
├─ src/
│  ├─ app/
│  │  ├─ (public)/                # nav + footer layout
│  │  │  ├─ page.tsx              # homepage
│  │  │  ├─ events/page.tsx       # explore + search
│  │  │  ├─ events/[slug]/page.tsx
│  │  │  ├─ organizers/[slug]/page.tsx
│  │  │  ├─ checkout/[reservationId]/page.tsx
│  │  │  ├─ checkout/result/page.tsx
│  │  │  ├─ orders/[reference]/page.tsx   # guest order access via signed key
│  │  │  ├─ transfers/[token]/page.tsx    # accept a ticket transfer
│  │  │  └─ about/ contact/ help/
│  │  ├─ (auth)/                  # login, register, forgot/reset password, verify email
│  │  ├─ account/                 # attendee dashboard
│  │  │  ├─ page.tsx  tickets/  orders/  notifications/  settings/
│  │  ├─ organizer/               # organizer dashboard
│  │  │  ├─ page.tsx  onboarding/  events/  events/new/
│  │  │  ├─ events/[eventId]/     # edit, tickets, attendees, promo-codes, staff, embed, analytics
│  │  │  ├─ wallet/  payouts/  settings/
│  │  ├─ ocean/                   # admin area (not /admin, to dodge bot probes): overview, users,
│  │  │                           # organizers, events, transactions, payouts, refunds, settings
│  │  ├─ scan/                    # event picker
│  │  │  └─ [eventId]/page.tsx    # camera scanner
│  │  ├─ embed/[eventSlug]/       # chrome-less checkout, own layout
│  │  └─ api/
│  │     ├─ auth/[...nextauth]/route.ts
│  │     ├─ v1/…                  # JSON endpoints, see §5
│  │     ├─ webhooks/paystack/route.ts
│  │     ├─ jobs/[job]/route.ts   # QStash deliveries (signature verified)
│  │     └─ cron/[task]/route.ts  # Vercel Cron (CRON_SECRET verified)
│  ├─ features/
│  │  ├─ auth/  discovery/  events/  ticket-tiers/  reservations/  checkout/
│  │  ├─ payments/  orders/  tickets/  transfers/  promo-codes/
│  │  ├─ organizers/  wallet/  payouts/  refunds/  scanner/
│  │  ├─ notifications/  analytics/  admin/  embed/
│  │  └─ <feature>/
│  │     ├─ components/
│  │     ├─ actions.ts            # server actions: the write API
│  │     ├─ queries.ts            # server-side reads, owner-scoped
│  │     ├─ service.ts            # domain logic shared by actions, jobs, webhooks
│  │     ├─ schemas.ts            # Zod, shared with React Hook Form
│  │     └─ __tests__/
│  ├─ components/
│  │  ├─ ui/                      # shadcn primitives
│  │  └─ shared/                  # PageHeader, DataTable, EmptyState, MoneyText…
│  ├─ db/
│  │  ├─ index.ts                 # Drizzle client (Supabase pooler)
│  │  └─ schema/                  # one file per domain: users.ts, events.ts, orders.ts…
│  ├─ lib/
│  │  ├─ env.ts                   # Zod-validated env, fails at boot
│  │  ├─ redis.ts  rate-limit.ts  jobs.ts (QStash)
│  │  ├─ paystack/                # client, signature verification, typed responses
│  │  ├─ cloudinary.ts
│  │  ├─ email/                   # sendEmail() + React Email templates
│  │  ├─ ticket-token.ts          # sign / verify QR tokens
│  │  ├─ qr.ts                    # QR code as one SVG path, for the page and the PDF
│  │  ├─ money.ts  dates.ts  slug.ts  result.ts  errors.ts  logger.ts
│  └─ server/
│     ├─ auth.ts                  # Better Auth config
│     ├─ session.ts               # getCurrentUser, requireUser, requireRole
│     └─ authz.ts                 # permission map + requireEventAccess
├─ tests/
│  ├─ integration/                # real Postgres + Redis (Docker)
│  └─ e2e/                        # Playwright
└─ scripts/
   └─ seed.ts
```

`service.ts` is the "services" layer the spec asks for. Webhooks, jobs and the payment-result page all call the same idempotent function, such as `fulfilOrder(reference)`, so the logic has one home.

---

## 2. System architecture

```mermaid
flowchart LR
  subgraph Clients
    B[Browser / mobile web]
    S[Scanner device]
    X[Organizer site + embed.js]
  end

  subgraph Vercel["Vercel — Next.js app (Node runtime)"]
    RSC[Server Components<br/>public pages ISR, dashboards dynamic]
    SA[Server Actions]
    API["/api/v1 route handlers"]
    WH["/api/webhooks/paystack"]
    JOB["/api/jobs/*"]
    CRON["/api/cron/*"]
  end

  PG[(Supabase Postgres<br/>source of truth)]
  RD[(Upstash Redis<br/>holds, rate limits, counters)]
  QS[Upstash QStash<br/>delayed + retried jobs]
  PS[Paystack]
  CL[Cloudinary]
  RS[Resend]

  B --> RSC & SA
  S --> API
  X -->|iframe| RSC
  SA & API --> PG & RD
  SA --> PS
  PS -->|webhook| WH --> QS --> JOB
  SA -->|enqueue| QS
  JOB --> PG & RD & PS & RS
  CRON --> PG & RD
  B -->|signed upload| CL
```

**Principles**

- **Postgres is the source of truth** for inventory sold, orders, tickets and money. Redis holds short-lived reservation state and is rebuildable from Postgres.
- **Fail closed.** If Redis is unreachable, checkout stops accepting new reservations rather than risk overselling.
- **The provider decides payment status.** The client never confirms a payment. Webhooks and the callback page both re-verify with Paystack's API.
- **Side effects run after commit.** Emails, notifications and PDFs are enqueued after the database transaction succeeds.
- **Rendering (Next.js 16 Cache Components):** public event data is cached with `use cache` + `cacheTag` and refreshed with `revalidateTag`/`updateTag` on edit, so pages serve a static shell instantly. Live ticket availability and anything that reads the session stream in behind `<Suspense>`. Dashboards are never cached per user without the user id in the cache key.
- **Public data loads at request time, never during `next build`.** Builds have no database access (CI builds without secrets). Homepage lists call `connection()` before their cached query (`features/discovery/queries.ts`); event and organizer pages read their `params` inside `<Suspense>` and have no `generateStaticParams`, so each page is rendered on its first visit and then served from the ISR cache. Cache tags: `events` (every listing), `event:<slug>`, `organizer:<slug>`. Phase 6 edits must call `revalidateTag`/`updateTag` with them.
- **Deploy the Vercel functions in Dublin (`dub1`)**, set in `vercel.json`, next to Supabase (eu-west-1). Measured in Phase 3: the search query executes in ~0.15 ms in Postgres, but each round trip from a machine in Nigeria takes ~115–235 ms, and a search needs two. Co-located, that is a few milliseconds.
- **Supabase is used as managed Postgres only.** Auth goes through Better Auth and media through Cloudinary. RLS is enabled with no policies on every table, so Supabase's public Data API exposes nothing. The app connects with its own role through the pooler.
- **Postgres driver pinned to `postgres@3.4.7`** (2026-12-14). 4.2.0 crashed the admin overview in production with `TypeError: e[a] is not a function` while serializing the parameters of queries run in parallel through Supabase's transaction pooler (port 6543): a parameter cache added in 4.x. Don't upgrade to 4.x without loading `/ocean` in production afterwards. 3.x can't send a raw `Date` inside a hand-written `sql` template: compare with Drizzle's operators (`gte(column, date)`) or pass `date.toISOString()`.
- **Query pipelining off (`max_pipeline: 0`)** (2026-12-14). The transaction pooler loses pipelined queries: a server connection was left `active` in `ClientRead` forever, so pages running queries in parallel (the admin overview) never finished streaming. One query per connection at a time; parallel queries use separate pool connections. Stuck pooler queries from local scripts were the same bug, not the network.
- **`postgres` is patched (`patches/postgres@3.4.7.patch`)** (2026-12-15). Upstream skips `sql.begin`'s connection reservation when `max_pipeline` is 0, so every transaction (checkout, payment confirmation, login's guest-order claim) failed with `UNSAFE_TRANSACTION` from 2026-12-14 until the patch. The patch always reserves the connection. Tests run on PGlite and can't catch this: after touching the driver, run a `db.transaction` against the real pooler. Drop the patch only together with `max_pipeline: 0`, or after upgrading to a version that fixes it.
- **`drizzle-orm` is patched (`patches/drizzle-orm@0.45.4.patch`)** (2026-12-15). A failed query's error used to carry its parameter values in its message and as a printed property, so a timed-out session lookup wrote the session token to Vercel's logs (through Better Auth's and Next's error printing, which our `redact` can't reach). The patch keeps the SQL in the message and makes `params` non-enumerable. postgres-js already hides its own copy (`parameters`) unless `debug` is on: keep it off. `tests/integration/query-errors.test.ts` guards this; re-check the patch when upgrading Drizzle.

---

## 3. Database schema

Conventions: `snake_case` plural tables, `uuid` primary keys (`gen_random_uuid()`), `timestamptz` for `created_at`/`updated_at`. Money is **`bigint` in kobo** with a `currency` column next to it. Public URLs use slugs or references, never sequential ids.

### 3.1 Relationships

```mermaid
erDiagram
  users ||--o| organizer_profiles : "becomes"
  users ||--o{ accounts : "oauth"
  users ||--o{ orders : "places (nullable: guest)"
  users ||--o{ tickets : "owns (nullable: guest)"
  users ||--o{ event_staff : "assigned"
  users ||--o{ notifications : "receives"
  organizer_profiles ||--o{ organizer_verifications : "submits"
  organizer_profiles ||--o{ payout_accounts : "has"
  organizer_profiles ||--o{ events : "hosts"
  organizer_profiles ||--o{ ledger_entries : "earns"
  organizer_profiles ||--o{ payouts : "requests"
  categories ||--o{ events : "groups"
  events ||--o{ ticket_tiers : "offers"
  events ||--o{ promo_codes : "has"
  events ||--o{ event_staff : "staffed by"
  events ||--o{ booking_reservations : "held by"
  booking_reservations ||--o| orders : "converts to"
  orders ||--o{ order_items : "contains"
  orders ||--o{ payments : "paid by"
  orders ||--o{ refunds : "refunded by"
  order_items ||--o{ tickets : "issues"
  ticket_tiers ||--o{ order_items : "sold as"
  tickets ||--o{ ticket_transfers : "moved by"
  tickets ||--o{ check_ins : "scanned as"
  payouts }o--|| payout_accounts : "sent to"
```

### 3.2 Tables

The spec's 16 models are all covered, with Transaction merged into the ledger (§0 #10). Supporting tables are marked *(support)*.

The first four tables follow Better Auth's required shape, plus our own columns.

**users**: `name`, `email` (unique, stored lowercase), `email_verified`, `image`, `role` (`attendee | organizer | admin`), `banned`, `ban_reason`, `ban_expires` (admin plugin), plus `phone` and `notification_prefs jsonb`.

**sessions** *(support, Better Auth)*: `user_id`, `token` (unique), `expires_at`, `ip_address`, `user_agent`, `impersonated_by`.

**accounts** *(support, Better Auth)*: `user_id`, `provider_id` (`credential` or `google`), `account_id`, `password` (hash, credential accounts only), OAuth tokens. Unique on `(provider_id, account_id)`.

**verifications** *(support, Better Auth)*: `identifier`, `value`, `expires_at`. Holds email verification and password reset tokens.

**organizer_profiles**: `user_id` (unique), `slug` (unique), `display_name`, `business_name`, `email`, `phone`, `description`, `logo_url`, `pending_logo_url`, `verification_status` enum `unverified | pending | verified | rejected`, `verified_at`.

**organizer_verifications**: `organizer_id`, `documents jsonb` (kind, Cloudinary *authenticated* asset id, format and page count; never public URLs), `status`, `reviewed_by`, `reviewed_at`, `rejection_reason`. Index `(status, created_at)`.

**payout_accounts** *(support)*: `organizer_id`, `bank_code`, `bank_name`, `account_name`, `account_last4`, `paystack_recipient_code`, `is_default`. The full account number is sent to Paystack and not stored.

**categories** *(support, admin-managed)*: `slug` (unique), `name`, `sort_order`, `is_active`.

**events**: `organizer_id`, `category_id`, `slug` (unique), `title`, `summary`, `description`, `status` enum `draft | pending_review | published | rejected | suspended | cancelled`, `starts_at`, `ends_at`, `timezone` (default `Africa/Lagos`), `format` enum `physical | online`, `venue_name`, `address`, `city`, `state`, `country`, `lat`, `lng`, `online_url` (shown to ticket holders only), `banner_url`, `pending_banner_url`, `gallery jsonb`, `faqs jsonb`, `currency`, `fee_bearer` enum `buyer | organizer`, `refund_policy` enum `no_refunds | until_7_days`, `min_age` (nullable, "18+ only"), `is_featured`, `series_id` (nullable), `published_at`, `search tsvector` (generated).
Indexes: `(status, starts_at)`, `(city, starts_at)`, `(category_id, starts_at)`, `organizer_id`, GIN on `search`, trigram on `title`.

**ticket_tiers**: `event_id`, `name`, `description`, `price_minor` (per unit), `quantity` and `sold_count` (in units), `tickets_per_unit` (1 by default; 10 for "Table for 10", which issues 10 separate tickets the buyer can hand out or transfer), `min_per_order`, `max_per_order`, `sales_start_at`, `sales_end_at`, `visibility` enum `public | hidden | presale`, `presale_password_hash`, `is_transferable`, `sort_order`.
Checks: `sold_count <= quantity`, `price_minor >= 0`, `min_per_order <= max_per_order`.

**booking_reservations**: `event_id`, `user_id` (nullable), `items jsonb` (`[{tierId, qty}]`), `status` enum `active | converted | expired | released`, `expires_at`. Index `(status, expires_at)`.

**orders**: `reference` (unique, e.g. `CT-7K4M9X`), `event_id`, `user_id` (nullable for guests), `reservation_id` (unique), `buyer_name`, `buyer_email`, `buyer_phone`, `currency`, `subtotal_minor`, `discount_minor`, `buyer_fee_minor`, `total_minor` (a check constraint enforces subtotal − discount + fee), snapshots `commission_rate_bps`, `commission_minor` (the platform's take, whoever paid it), `fee_bearer` and `refund_policy`, `promo_code_id`, `is_complimentary` (given free by the organizer: ₦0, no payment, no ledger entry), `status` enum `pending | paid | failed | expired | refunded | partially_refunded | needs_review`, `access_key_hash` (guest order link), `paid_at`, `confirmation_sent_at`.
Indexes: `(event_id, status)`, `user_id`, `lower(buyer_email)`.

**order_items** *(support)*: `order_id`, `tier_id`, `tier_name` (snapshot), `quantity`, `unit_price_minor`.

**tickets**: `order_item_id`, `event_id` (denormalised for scanning), `tier_id`, `seq` (position within the item), `code` (unique, 8-char manual entry code), `token_version int`, `holder_name`, `holder_email`, `owner_user_id` (nullable), `status` enum `valid | cancelled | refunded`, `checked_in_at`, `checked_in_by`.
Unique on `(order_item_id, seq)`, so re-running fulfilment cannot issue duplicates. Index `(event_id, status)`.

**ticket_transfers** *(support)*: `ticket_id`, `from_user_id`, `to_email`, `to_user_id`, `token_hash`, `status` enum `pending | accepted | cancelled | expired`, `expires_at`, `accepted_at`. A partial unique index on `ticket_id WHERE status = 'pending'` allows only one open transfer per ticket.

**promo_codes**: `event_id`, `code` (stored uppercase), `type` enum `percent | fixed`, `value`, `tier_ids uuid[]` (null means all tiers), `min_quantity` (group discounts), `max_uses`, `used_count`, `starts_at`, `ends_at`, `is_active`. Unique on `(event_id, code)`.

**payments**: `order_id`, `provider` (`paystack`), `reference` (unique), `amount_minor`, `currency`, `status` enum `pending | success | failed | abandoned`, `provider_transaction_id`, `channel`, `provider_fee_minor`, `paid_at`. One order can have several attempts, each with its own reference.

**webhook_events** *(support)*: `provider`, `event_key` (unique: `event` + `data.id` + `data.status`), `received_at`, `processed_at`. Paystack payloads carry no event id, so the key is derived. The real idempotency guard is the status transition in §6.

**ledger_entries** (the spec's FinancialLedger and Transaction): `organizer_id`, `type` enum `sale | refund | chargeback | release | payout | payout_reversal`, `bucket` enum `pending | available | paid_out`, `amount_minor` (signed), `currency`, `order_id`, `refund_id`, `payout_id`, `created_at`.
Unique on `(type, bucket, order_id, refund_id, payout_id)`, nulls not distinct, for idempotency. Index `(organizer_id, bucket)`. A **Postgres trigger rejects UPDATE and DELETE**, so the ledger is append-only and corrections are new entries. Balances are `SUM(amount_minor) GROUP BY bucket`.

**payouts**: `organizer_id`, `payout_account_id`, `amount_minor`, `currency`, `reference` (unique), `status` enum `requested | approved | processing | paid | failed | rejected | cancelled`, `paystack_transfer_code`, `reviewed_by`, `failure_reason`, `paid_at`.

**refunds**: `order_id`, `payment_id`, `amount_minor`, `reason`, `status` enum `pending | processed | failed`, `reverses_sale` (an admin refund of issued tickets, which takes the organizer's share back), `provider_refund_id`, `initiated_by`. Whole orders only: one pending or processed refund of issued tickets per order.

**refund_requests**: `order_id`, `reason`, `status` enum `pending | approved | declined`, `decided_by`, `decided_at`, `decision_note`. One pending request per order (partial unique index).

**check_ins**: `ticket_id`, `event_id`, `scanned_by`, `method` enum `qr | manual`, `result` enum `admitted | already_used | invalid | wrong_event | cancelled`, `created_at`. Every scan attempt is recorded. A partial unique index on `ticket_id WHERE result = 'admitted'` blocks a second admission even if application code is wrong.

**notifications**: `user_id`, `type`, `title`, `body`, `link`, `read_at`. Index `(user_id, read_at, created_at DESC)`.

**event_staff** *(support)*: `event_id`, `user_id`, `role` (`scanner`), `invited_by`. Unique on `(event_id, user_id)`.

**event_staff_invites** *(support)*: `event_id`, `email`, `token_hash` (unique, SHA-256 of the emailed token), `invited_by`, `expires_at`. Unique on `(event_id, email)`; inviting again replaces the token. Deleted when accepted, since the `event_staff` row is then the record.

**audit_logs** *(support, append-only)*: `actor_id`, `action` (e.g. `payout.approved`), `target_type`, `target_id`, `metadata jsonb`, `ip`. Written for anything that changes money, roles, verification or event status.

**platform_settings** *(support)*: `key` primary key, `value jsonb`. Holds the commission (`commission_rate_bps`, `commission_flat_minor`), Paystack's fee schedule (`paystack_fee`), settlement days and supported currencies.

**event_daily_stats** *(support)*: `event_id`, `day`, `views`. Views are counted in Redis (one per visitor per event per Lagos day, kept 8 days) and copied here nightly by `/api/cron/flush-views` (Vercel Cron, `Authorization: Bearer CRON_SECRET`; without the secret the route is a 404). The copy sets each day's count rather than adding, and covers all 8 days, so a missed night is caught up. Analytics reads Postgres for older days and Redis for the last 8, never both for one day.

**Analytics figures** come from the order snapshots, paid and not complimentary: *gross* = subtotal − discount; *commission* = `commission_minor`, whoever paid it; *processing* = buyer fee less any commission the buyer paid; *net* = gross less the commission when the event absorbs it (the same figure fulfilment credits to the ledger). Conversion = orders ÷ page views.

**newsletter_subscribers** *(support)*: `email` (unique), `confirmed_at`.

### 3.3 Ownership rules

- Organizer data is always queried with `organizer_id` taken from the session, never from the request.
- Attendee data is scoped by `user_id`, or for guests by `order.reference` plus a matching `access_key`.
- A lookup the caller is not allowed to see returns **404, not 403**, so the response doesn't reveal that the record exists.

---

## 4. Authentication and authorization

### Authentication: Better Auth + Drizzle adapter

Chosen on 2026-12-01 instead of the spec's Auth.js: Auth.js v5 never left beta and is in maintenance mode.

- **Methods:** email + password, and Google OAuth.
- **Sessions are stored in Postgres** (`sessions` table) behind an httpOnly, secure, `SameSite=Lax` cookie. Revoking a session deletes its row. The cookie cache stays off, so a ban or password change takes effect on the next request.
- **Roles and suspension** come from Better Auth's **admin plugin**: `users.role` (`attendee | organizer | admin`) and `users.banned`. Banning a user deletes all their sessions. `setRole` and `ban` are only callable by admins; the Phase 8 admin screens wrap them so every call writes an audit row. Admin and organizer are separate accounts: admins can't register as organizers. The first admin is created with `pnpm make-admin <email>`.
- `getCurrentUser()` in `server/session.ts` is the only way app code reads the session. It returns a narrow DTO and is called inside a `<Suspense>` boundary, as Cache Components requires.
- **Passwords:** Better Auth's default scrypt hashing (memory-hard, on the OWASP-recommended list) with no native dependency. Minimum 8 characters, no composition rules.
- **Email verification and password reset:** single-use tokens in `verifications`, sent through `lib/email`. Verification links last 24 hours and reset links 30 minutes. Responses never reveal whether an email is registered. Password reset revokes all other sessions.
- **Verified email is required** for organizer registration, ticket transfers and payouts. Login and buying tickets work before verification.
- **Account linking:** a Google sign-in links to an existing account only when Google reports the email as verified.
- **Rate limits:** Better Auth's built-in limiter for auth endpoints, stored in Upstash Redis. Upstash Ratelimit covers app endpoints (reservations, transfer acceptance, scanning).
- **Guest buyers:** when someone registers or verifies an email, past guest orders and tickets with that verified email are attached to the account.

### Authorization

Global role on `users.role`, with event-scoped rights from `event_staff`:

| Capability | Attendee | Organizer | Scanner (per event) | Admin |
|---|---|---|---|---|
| Browse, buy, own tickets | ✓ | ✓ | ✓ | ✓ |
| Create and manage own events | | ✓ (own) | | ✓ (any) |
| View own attendees, export CSV | | ✓ (own) | | ✓ |
| Wallet, payout requests | | ✓ (verified) | | |
| Scan tickets for an event | | ✓ (own events) | ✓ (assigned) | ✓ |
| Approve events, organizers, payouts, refunds | | | | ✓ |
| Change roles, suspend users | | | | ✓ |

Enforcement happens in layers:

1. **Proxy/middleware:** checks that a session cookie exists for `/account`, `/organizer`, `/ocean` and `/scan`, and redirects to login otherwise. This is UX only, not a security boundary. `/ocean` is the exception: with no session cookie it returns a real 404, same as `/admin`, so its existence isn't revealed. Admins sign in at `/login` first.
2. **Layouts:** `requireRole()` before rendering a dashboard.
3. **Every server action and route handler:** `requireUser()`, `requireRole()` or `requireEventAccess(eventId, "scan" | "manage")`. Each action carries its own check, even when the page has one too.
4. **Queries:** the owner key is part of every `WHERE`, never fetch-then-compare.
5. **Database:** constraints and append-only triggers on money and check-ins.

**Admin accounts** (decided 2026-12-14, replacing the two-factor plan): no two-factor sign-in is built. Instead an admin signs in with their password only — Google sign-in, emailed links and password-reset emails are refused for admin accounts — and an admin session ends 12 hours after sign-in, refreshed or not (`server/auth.ts` database hooks). The password is therefore the whole protection: it must be long and unique, and a forgotten one is reset directly in the database. The accounts that hold the real keys (Paystack, Vercel, Supabase, GitHub, Cloudinary, Upstash) should each have two-factor on.

---

## 5. API route structure

Following the spec and the handbook, **UI mutations use server actions** (each validated with Zod, authorized and rate-limited). **Route handlers** are for callers that aren't our own pages: webhooks, jobs, cron, the scanner, file downloads and the embed loader.

Every route handler returns the same JSON envelope: `{ data, meta: { requestId } }` on success, and `{ error: { code, message, requestId, fields? } }` on failure. Each route's request, response and limits: [`docs/api.md`](api.md).

### Route handlers

| Method | Path | Caller | Purpose |
|---|---|---|---|
| `GET/POST` | `/api/auth/[...all]` | Better Auth | Sign in/up, OAuth callback, verification, reset, admin |
| `POST` | `/api/v1/events/:id/views` | Event page (`sendBeacon`) | Counts a view for Trending: one per visitor per event per day, in Redis. Always 204 |
| `GET` | `/api/newsletter/confirm` | Newsletter email link | Double opt-in confirmation (HMAC of the email), then redirects to `/newsletter` |
| `POST` | `/api/v1/scan` | Scanner | Validate a QR token or manual code and check in |
| `GET` | `/api/v1/scan/:eventId/stats` | Scanner | Checked-in vs total, polled |
| `GET` | `/api/v1/tickets/:id/pdf` | Attendee, guest link | Ticket PDF, rendered on demand |
| `GET` | `/api/v1/orders/:reference/tickets.pdf` | Guest link (`?key=`) | All valid tickets in an order, one A5 page each. Rate limited per IP |
| `GET` | `/api/v1/organizer/events/:id/attendees.csv` | Organizer | CSV export |
| `GET` | `/api/v1/orders/:reference/status?key=` | Embed iframe | The order's status while the buyer pays in another tab. Authorised by the order link key; 40 a minute per order; reads the database only |
| `POST` | `/api/webhooks/paystack` | Paystack | `charge.success`, `transfer.*`, `refund.*` |
| `POST` | `/api/jobs/:job` | QStash | `fulfil-order`, `release-reservation`, `send-email`, `process-payout`… |
| `GET` | `/api/cron/:task` | Vercel Cron | `release-settlements`, `flush-views`, `reconcile-inventory`, `resend-confirmations`, `event-reminders` (once a day each, `vercel.json`) |

### Server actions by feature

- **reservations:** `reserveTickets`, `releaseReservation`
- **checkout:** `applyPromoCode`, `startCheckout` (creates the order and payment, initializes Paystack), `unlockPresale`
- **events:** `createEventDraft`, `updateEvent`, `submitEventForReview`, `cancelEvent`, `duplicateEvent`
- **ticket-tiers:** `createTier`, `updateTier`, `deleteTier` (only while nothing is sold)
- **promo-codes:** `createPromoCode`, `updatePromoCode` (a used code keeps its name; the limit can't drop below its uses), `setPromoCodeActive` (codes are switched off, never deleted, as orders point at them)
- **embed:** `reserveEmbed`, `releaseEmbed`, `startEmbedCheckout` (guest only; returns the Paystack URL instead of redirecting)
- **tickets / transfers:** `startTransfer`, `acceptTransfer`, `cancelTransfer`
- **attendees:** `listAttendees`, `attendeeSummary`, CSV export (cells starting `= + - @` are prefixed with `'` so spreadsheets don't run them), `issueComplimentaryTickets` (takes stock like a sale: Redis counter first, then Postgres; audit-logged)
- **account:** `updateProfile`, `updatePreferences` (password changes and signing out other devices go straight to Better Auth from the browser)
- **notifications:** `markAllRead`, `openNotification`
- **organizers:** `registerOrganizer`, `submitVerification`, `addPayoutAccount` (resolves the account with Paystack), `inviteScanner`
- **payouts:** `requestPayout`. Admin: `approvePayout`, `rejectPayout`, `sendPayout`, `checkPayout`
- **refunds:** buyer `requestRefund` (from the order link). Admin: `refundOrder` (whole order, ticket price), `approveRequest`, `declineRequest`, `markRefundFailed`
- **admin:** `reviewEvent`, `reviewOrganizer`, `setUserStatus`, `setUserRole`, `updatePlatformSettings`, `featureEvent`

A full reference with Zod schemas and error codes will be kept in `docs/api.md` as each phase lands.

---

## 6. Payment processing workflow (Paystack)

```mermaid
sequenceDiagram
  participant U as Buyer
  participant A as App (server action)
  participant DB as Postgres
  participant PS as Paystack
  participant W as Webhook → QStash job

  U->>A: startCheckout(reservationId, buyer details, promo)
  A->>DB: load active reservation; price from tiers + promo (server-side)
  A->>DB: tx: create order (pending) + payment (pending, reference); claim promo use
  A->>PS: initialize transaction (amount, email, reference, callback_url)
  PS-->>U: Paystack checkout (popup, or redirect fallback)
  U->>PS: pays
  PS->>W: charge.success (signed)
  W->>W: verify HMAC-SHA512 → record webhook_event → enqueue
  W->>PS: GET /transaction/verify/:reference
  W->>DB: fulfilOrder() tx (below)
  PS-->>U: redirect to /checkout/result?reference=…
  U->>A: result page calls the same fulfilOrder() → shows tickets
```

**`fulfilOrder(reference)`** is idempotent and runs from the webhook job, the result page and the reconciliation cron:

1. Call Paystack **verify**. Continue only if `status = success`, `amount === payment.amount_minor` and the currency matches. A mismatch sets the order to `needs_review` and alerts an admin, with no automatic fulfilment.
2. In one transaction:
   1. `UPDATE payments SET status='success' … WHERE reference=$1 AND status='pending'`. If 0 rows changed, it's already done, so stop. **This is the idempotency guard.**
   2. Mark the order `paid`.
   3. Per tier: `UPDATE ticket_tiers SET sold_count = sold_count + n WHERE id=$t AND sold_count + n <= quantity`. If 0 rows changed, roll back and go to the late-payment path. This is the final oversell guard.
   4. Insert tickets with a unique `(order_item_id, seq)`.
   5. Insert ledger entries (see the example below).
   6. Mark the reservation `converted`.
3. After commit: convert the Redis hold (§7), then send the confirmation email (with the PDF attached) after the response. In-app and organizer notifications come with their phases.

**Other outcomes**

| Case | Handling |
|---|---|
| Payment failed | Payment → `failed`. The reservation stays active, so the buyer can retry with a new reference until the hold expires. |
| Abandoned | The `release-reservation` job fires at expiry. It **verifies with Paystack first** to catch a payment in flight, then expires the order, marks the payment `abandoned`, releases the hold and returns the promo use. |
| Late payment (hold already expired) | `fulfilOrder` tries to take stock again. If stock is there, it fulfils normally. If not, the order goes to `needs_review`, a **full refund is triggered automatically**, and the buyer is emailed. |
| Duplicate webhook | Stopped at `webhook_events` (unique key) and at the `pending → success` guard. |
| Refund | Admin action (or an approved buyer request) → tickets `refunded` at once, `refunds` row `pending` → Paystack Refund API for the ticket price → buyer emailed → `refund.processed` webhook → order `refunded`, organizer's share debited from available. |
| Payout | Organizer requests up to the available balance → admin approves → an admin sends it (Paystack Transfer) → `transfer.success` / `transfer.failed` / `transfer.reversed` webhook, re-verified with Paystack, updates the payout and ledger. |

**Fees** (`features/checkout/pricing.ts`): commission = `commission_rate_bps` of the ticket amount after discount + `commission_flat_minor` per paid unit (both in `platform_settings`). If the event's `fee_bearer` is `buyer`, it's added at checkout as the "service fee"; if `organizer`, it's taken from the organizer's share, capped at that share. The buyer always pays a "payment processing" fee: Paystack's charge on the whole amount, grossed up so it's exactly covered. Platform revenue is `orders.commission_minor`; the organizer's ledger is credited subtotal − discount − (absorbed commission).

**Organizer ledger example** (₦10,000 ticket, the buyer pays the commission; with an absorbed commission the sale would be +945,000):

| type | bucket | amount (kobo) |
|---|---|---|
| sale | pending | +1,000,000 |
| release *(next business day after payment)* | pending | −1,000,000 |
| release | available | +1,000,000 |
| payout | available | −1,000,000 |
| payout | paid_out | +1,000,000 |

> To check against current Paystack documentation in Phase 4, before any code is written: transaction initialize/verify, webhook signature header and IP list, Refund API and its webhook events, Transfer recipient + Transfer APIs (they need business verification and a funded balance), and which currencies the CronTicket merchant account supports.

---

## 7. Redis inventory reservation workflow

**Goal:** hold stock for 10 minutes, never oversell, and stay consistent with Postgres.

**Keys** share an event hash tag, so one Lua script can touch all tiers of an event atomically:

```
ct:{evt:<eventId>}:avail:<tierId>     INT   units available to reserve
ct:{evt:<eventId>}:holds              ZSET  member=reservationId, score=expiresAt(ms)
ct:{evt:<eventId>}:hold:<resId>       HASH  tierId → qty
```

**`reserve` (Lua, atomic)**

```
1. Sweep: for each reservationId in ZRANGEBYSCORE holds -inf now
     → INCRBY avail:<tier> qty for each item; DEL hold:<id>; ZREM holds <id>
2. For each requested tier: if avail < qty → return {error, tierId}   (nothing changed)
3. For each requested tier: DECRBY avail:<tier> qty
4. HSET hold:<resId> …; ZADD holds <expiresAt> <resId>
```

**`release(resId)`:** `ZREM holds resId`. Stock is returned only if ZREM removed something, so releasing twice is a no-op.

**`convert(resId)`:** `ZREM` + `DEL`, **without** returning stock. If the hold had already been swept, it tries to take stock again (`avail >= qty`), and the late-payment path handles a failure.

**Flow**

1. The buyer picks tiers. `reserveTickets` validates them in Postgres: sales window, min/max per order, presale unlock, tier visibility and event published. Then it runs `reserve` with `expiresAt = now + 12 min`.
2. A `booking_reservations` row is written with the same id and expiry.
3. QStash schedules `release-reservation` with a **12-minute delay**.
4. The UI shows a **10-minute** countdown. The 2-minute server grace covers payments still in flight when the timer hits zero.
5. Expiry is handled in three places, so a lost job never strands stock:
   - the delayed QStash job releases the hold precisely on time;
   - every `reserve` call sweeps expired holds for that event;
   - a nightly `reconcile-inventory` cron rebuilds each avail counter as `avail = quantity − sold_count − (active reservations in Postgres)`, then logs and alerts if Redis had drifted.

**Organizer edits:** changing a tier's quantity applies the difference with `INCRBY` and refuses to go below `sold_count + held`.

**Why Postgres still guards:** Redis keeps contention off the database during a flash sale. The conditional `sold_count` update in §6 makes overselling impossible even if Redis is wrong.

**Rate limiting:** `reserveTickets` is limited per IP and per event, which stops a bot from holding all stock. Per-order maximums apply too.

---

## 8. QR ticket generation and verification

### Token

```
QR payload  =  CT1.<base64url(ticketId ‖ tokenVersion)>.<base64url(HMAC-SHA256(TICKET_SIGNING_SECRET, payload))[:16 bytes]>
Manual code =  8 characters, Crockford base32 (no 0/O, 1/I/L), unique, shown under the QR
```

- **Signed, not stored:** the QR can be re-rendered at any time for the dashboard, PDF and email. A database leak does not let anyone forge tickets, because forging needs the secret.
- **Transfers and cancellations** bump `token_version`, so every old QR and PDF stops working immediately.
- `CT1` versions the format, so the signing secret can be rotated later.
- QR images are drawn with the `qrcode` package, as one SVG path (`lib/qr.ts`) that the page and the PDF both draw: black on white in every theme. PDFs are rendered on demand with `@react-pdf/renderer` (`features/orders/ticket-pdf.tsx`), so none are stored. The PDF uses the built-in Helvetica, which only has Windows-1252 glyphs, so dynamic text is filtered (emoji dropped) and it shows no prices (no ₦ glyph).
- `TICKET_SIGNING_SECRET` is its own secret, not reused from auth. Changing it voids every issued ticket.

### Verification (`POST /api/v1/scan`)

1. `requireEventAccess(eventId, "scan")`: the event's organizer, an assigned scanner or an admin. Rate limited per scanner.
2. Parse the QR. Verify the HMAC with `timingSafeEqual`, or look up the manual code. Failure → `invalid`.
3. Load the ticket `WHERE id = $1 AND event_id = $eventId`. A ticket for another event → `wrong_event`. An old `token_version` → `invalid` ("Ticket was transferred"). Status not `valid` → `cancelled`.
4. **Atomic check-in:**
   `UPDATE tickets SET checked_in_at = now(), checked_in_by = $scanner WHERE id = $1 AND status = 'valid' AND checked_in_at IS NULL RETURNING …`
   If no row is returned → `already_used`, with the earlier time and scanner name.
5. Insert a `check_ins` row for every attempt. The partial unique index is the backstop.
6. Respond with the result, holder name, tier, event and timestamps.

### Scanner UI (`/scan/[eventId]`)

- Full-screen camera through `html5-qrcode`. Results are shown in colour (green = admitted, red = already used or invalid) with text and an icon, so the meaning doesn't depend on colour alone. The device vibrates on a result, and the screen is kept awake with the Wake Lock API.
- A manual code field is always visible, for a damaged screen or a printed code.
- A running "checked in / total" counter.
- **The scanner needs a network connection in v1.** Offline scanning (pre-synced signed list, later reconciliation) is listed as a possible follow-up.

---

## 9. Development milestones

Each phase ends with its tests passing, a clean `tsc` and lint, a Vercel preview deploy, and a short check-in with you before the next phase starts.

| Phase | Scope | Exit criteria |
|---|---|---|
| **1. Foundation** | Scaffold Next.js 16 + TS strict + Tailwind v4 + shadcn/ui; handbook in the project; `lib/env.ts`; Drizzle + all §3 schemas + migrations + triggers + RLS deny-all; DB and Redis clients; error envelope, logger, health check; root layout, theme (light/dark), brand tokens; seed script; Vitest with PGlite (in-process Postgres, since Docker isn't installed); CI workflow. Each remaining adapter lands with its first user: Resend in Phase 2, Cloudinary in Phase 3, QStash and Paystack in Phase 4, so no unused code ships | `pnpm build` passes; migrations apply to a fresh DB; seed creates realistic demo data; CI runs lint, types, tests and build |
| **2. Auth** | Register, login, Google, verify email, reset password, session revocation, roles, protected layouts, organizer registration (logo and verification documents move to Phase 6 with Cloudinary); `make-admin` script. Browser end-to-end tests (Playwright) wait until a real database is connected; the flows are covered by integration tests against Better Auth on PGlite | The four authorization tests (allowed, denied, unauthenticated, other owner → 404) pass for every protected area |
| **3. Public site** | Homepage, explore + filters + full-text search, event details, organizer profiles, categories, newsletter, SEO metadata + sitemap | Lighthouse mobile ≥ 90 on the home and event pages; search returns in < 300 ms with seed data. *Status: built. Lighthouse can't run on the dev machine, so it is checked on the first preview deploy; search is ~0.15 ms in Postgres, and the end-to-end time depends on the function region (see §2).* |
| **4. Ticketing + payments** | Tiers, presale, Redis reservations, checkout (guest + signed-in), promo codes, Paystack, webhooks, fulfilment, QR, PDF, confirmation email | Concurrency test: 200 parallel reserves on 50 stock → exactly 50 succeed. Double-webhook test → one order, one set of tickets. Late-payment refund path tested |
| **5. Attendee dashboard** | My tickets, orders, downloads, transfers, profile, notification preferences | Transfer invalidates the old QR (tested) |
| **6. Organizer dashboard** | Event wizard (including who pays the fee, refund policy and age limit, with a fee calculator), event management, attendees + CSV, complimentary tickets, promo codes, analytics charts, wallet, payout requests, scanner invites | Ledger balances match the hand-calculated fixtures |
| **7. Scanner** | `/scan`, camera + manual, permissions, live stats | Duplicate-scan and wrong-event tests pass; usable one-handed on a mid-range Android |
| **8. Admin** | Overview metrics, users, organizer verification, event approvals, transactions, payouts, refunds, platform settings, admin sign-in hardening, audit log viewer | Every admin action writes an audit row |
| **9. Embed** | `/embed/[eventSlug]`, `embed.js` (iframe + auto-resize via `postMessage`), snippet generator with copy button, theme options | Works on a plain HTML test page; payment opens in a new tab and the iframe picks up the result by polling. Embed checkout is guest-only, because browsers block third-party cookies |
| **10. Hardening + launch** | Security headers / CSP (`frame-ancestors` open only on `/embed`), payment + inventory load tests, a11y pass, Sentry (recommended), README, `docs/api.md`, production env | Handbook production checklist (§39) complete |

### Keys needed, by phase

Test mode is fine for all of them.

- **Phase 1 (to run against real services):** Supabase project, Upstash Redis.
- **Phase 2:** Google OAuth client, Resend (plus a verified sending domain before launch). The first deploy (Phase 3) runs without Resend: production starts without the key, logs the subject of each unsent email and never its links, so sign-up verification and password reset don't work there until the key is added. Restore the startup check in `lib/env.ts` once it is.
- **Phase 3:** optional Google Maps **Embed** API key (`GOOGLE_MAPS_EMBED_API_KEY`) for the venue map; without it event pages show a "Get directions" link only. Cloudinary moves to Phase 6, when banners and logos are uploaded.
- **Phase 4:** Paystack test keys (plus the webhook URL `/api/webhooks/paystack`, events `charge.success` and refunds), Upstash QStash (token and both signing keys), and `TICKET_SIGNING_SECRET`, which is generated rather than issued: a separate random value per environment, never changed once tickets exist.
- **Phase 6:** `CRON_SECRET` in Vercel (Production; added 2026-12-14). Without it the nightly crons are 404s: page views are never copied to Postgres and **sales never move from pending to available**, so no payout can be requested. Cloudinary (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`; all three or none) for banners, logos and verification documents, in `.env.local` and in Vercel (Production; added 2026-12-14). `ADMIN_EMAIL` (Phase 8, optional) switches on `/ocean/login`.

---

### Phase 3 notes

- **Search:** Postgres full-text search on `events.search` with prefix matching ("afrob" finds "Afrobeats"), plus trigram word similarity on the title for typos. Filters: text, city, state, category, date preset or specific day (Lagos time), free/paid, price range (a public tier inside it), online/in person. All filters live in the URL, so results can be shared.
- **Status badges** (`features/discovery/badges.ts`) come from one function used by cards and the details page: Cancelled, Event ended, Sold out, Selling fast (≥ 80% sold), Coming soon (no public tier on sale yet), Presale, Free entry.
- **Trending** = most viewed events over the last 7 days, counted in Redis by a beacon from the browser. "Near you" uses Vercel's `x-vercel-ip-city` header and falls back to Lagos.
- **Not built yet:** "Recommended events" needs purchase history (Phase 5). About, Contact and Help pages need real copy and a support email. Before any newsletter is actually sent, add an unsubscribe link and route.
- **Unknown slugs** render the not-found page with `noindex`, but the HTTP status is 200 because the response has already started streaming. `/ocean` still gets a real 404 from the proxy.

### Phase 4 notes

- **Holds** (`features/reservations/inventory.ts`): one Lua script per operation. A reserve is all-or-nothing across tiers, sweeps expired holds first, and is idempotent per hold id, because the Upstash client retries after network errors. A tier's counter is created from Postgres on first use (`quantity − sold_count − active holds`).
- **One hold per browser**, kept in an httpOnly `ct_hold` cookie. The checkout page and the release action only act on that id, so a shared checkout link opens nothing. Starting a new hold releases the previous one.
- **The ticket form uses − / + steppers** that only move through a tier's allowed quantities (0, then `min_per_order` to the per-order maximum or what's left), posting to a server action. The server drops anything that isn't a positive whole number and checks the limits again.
- **The public area has its own `not-found.tsx`**, without the header and footer: `notFound()` from a public page renders inside the public layout, and the root 404 page (for unmatched URLs) brings its own header.
- **Refund policy, fee bearer and age limit** are event columns, set to defaults (`no_refunds`, `buyer`, none) until the Phase 6 wizard lets organizers choose. Wording lives in `features/checkout/refund-policy.ts` and is reused on the event page, checkout, `/refund-policy` the order page, the ticket PDF and the confirmation email. Refund *requests* under the 7-day policy have no flow yet (Phase 5/6). The `/refund-policy` text is plain-language and should be checked by a lawyer before launch.
- **Paystack's `callback_url` has no query string**: Paystack appends `?trxref=…&reference=…` itself, so a reference of ours arrived twice and the result page rejected it.
- **Presale codes** are hashed with scrypt and matched case-insensitively. Reserving is rate limited per IP and per IP + event, which also limits code guessing.
- **Checkout** (`features/checkout`): Paystack's hosted page by redirect (no Paystack script on our pages). The order, its items and a pending payment are written before the redirect; starting again on the same hold reuses the order and opens a new payment, leaving earlier attempts pending in case one was paid. A promo use is claimed with the order (conditional update against `max_uses`) and returned if the code is dropped. Applying a promo code is a GET (`?promo=`), so the server re-prices the page. The buyer fee schedule lives in `platform_settings.paystack_fee`.
- **Guest order links** (`/orders/<reference>?key=…`) carry `HMAC(BETTER_AUTH_SECRET, "order-access:" + reference)`: derived, so the confirmation email can rebuild it; only its SHA-256 is stored and it is compared in constant time. A wrong key is a plain 404. The page sends no Referer and is `noindex`. The result page links to it only for the browser holding the hold cookie; anyone else with the payment URL sees a masked email.
- **Confirmation email** (`features/orders/confirmation.ts`): fulfilment calls `orderPaid(orderId)` whenever an order is known to be paid (webhook, result page, free checkout), and the email is sent with `after()`, so neither the buyer nor Paystack waits for the PDF. The order is claimed by setting `confirmation_sent_at` while it is null, so it goes once; a failed send clears it, and the next confirmation of the payment (a result-page visit) tries again. An order paid only by webhook whose email failed is retried by the nightly `resend-confirmations` cron (Phase 10).
- **Fulfilment** (`features/payments/fulfilment.ts`): one function, `fulfilPayment`, serves the webhook and the return page. It never trusts the caller: it verifies the reference with Paystack, checks amount and currency (a mismatch marks the order `needs_review`), then in one transaction moves the payment to success and, if the order is still pending or expired, takes stock with a conditional `sold_count` update and issues the tickets. Running it twice is harmless; the second run finds the payment already settled.
- **The webhook fulfils inline**, not through a QStash job: fulfilment is a few queries plus one Paystack call, well inside the webhook timeout, and Paystack already retries failed deliveries. Each event is recorded by key, and marked processed only after it succeeds, so a retry after a crash runs again.
- **Late or duplicate payments are refunded automatically.** If the order expired and the stock is gone, or the order was already paid by another attempt, the payment is kept as a refund row and refunded through Paystack after commit. `refund.processed` / `refund.failed` webhooks settle the row.
- **Hold expiry:** reserving schedules a QStash job (`/api/jobs/release-reservation`) for just after the hold ends. It first checks any open payment with Paystack (a buyer may have paid at the last second), then expires the order, returns the promo use and releases the hold. Job routes check the QStash signature and return 404 otherwise. Without `QSTASH_TOKEN` (dev, tests) jobs are logged and skipped; the Redis sweep still frees the stock.
- **Free orders** skip Paystack: tickets are issued in the checkout transaction and the buyer goes straight to `/checkout/result?order=…`.
- **The result page calls `connection()` first.** It reads the clock and calls Paystack; without it, Cache Components prerenders the page and both are blocked, so it always showed "pending".
- **Paystack keys:** the app refuses a live secret key (`sk_live_`) outside production.
- **Testing:** the hold scripts need a real Redis, so `tests/integration/reservations.test.ts` runs against the Upstash database in `.env.local` (throwaway keys, deleted afterwards). CI has no secrets and skips it. From the dev machine the connection to Upstash in Ireland occasionally drops a request ("fetch failed"); rerun before suspecting the code.
- **Exit criteria, where they're tested:** 200 simultaneous buyers for the last 50 tickets → exactly 50 holds (`reservations.test.ts`); one set of tickets however many times a payment is confirmed, by webhook and result page at once (`fulfilment.test.ts`); late payments: tickets issued if stock remains, a full refund if not (`fulfilment.test.ts`).
- **Demo data:** the seed gives Afrobeats Under the Stars a presale tier (code `AFROINSIDER`), the promo code `LAGOS10` and the 7-day refund policy; Detty December has the organizer absorbing fees and an 18+ limit; Sunday Praise Concert is free. The seed skips events that already exist, so a database seeded before a change needs the new rows added by hand.
- **Not built yet:**
  - refund requests under the 7-day policy (Phase 5/6);
  - the crons that resend unsent confirmations and reconcile inventory: built in Phase 10.

### Phase 5 notes

- **Guest purchases join an account** (`features/tickets/claim.ts`): orders and tickets bought with an email are attached to the account with that email, but only once the email is verified, so nobody can claim someone else's tickets by signing up with their address. It runs on every sign-in and right after verification.
- **My tickets** (`/account/tickets`): upcoming, past and a transfer history, grouped by event. Each ticket has its own page with the QR code, the manual code and a single-ticket PDF (`/api/v1/tickets/:id/pdf`, owner only, 30 per 10 minutes).
- **Orders** (`/account/orders`): paid, refunded and under-review orders with their payments and refunds. The service fee and Paystack processing are shown as separate lines, here and on the guest order page.
- **Transfers** (`features/transfers`): the sender needs a verified email; only a valid, unused ticket can be sent, before the event starts, to someone else, one open transfer per ticket (a partial unique index). The link expires after 72 hours or when the event starts, whichever is first, and only its SHA-256 is stored. Accepting needs a signed-in, verified account with exactly the address it was sent to. The ticket moves only if the sender still owns it unused; its token version goes up and it gets a new manual code, so the sender's QR code, PDF and code all stop working. The buyer's order page and order PDF leave out tickets they gave away. Sending is rate limited to 10 an hour (each one emails an address the user typed), accepting to 20 per 10 minutes.
- **Settings** (`/account/settings`): name and phone (the phone prefills checkout), password change (signs out every other device; `/change-password` is limited to 5 a minute because it checks the current password), notification switches, and the devices currently signed in with "sign out of other devices". Accounts with only Google sign-in set a password through the reset email, which creates one.
- **In-app notifications** (`features/notifications`): written after the work they report has committed, never throwing, and only if the user's in-app switch is on. Sent for: tickets ready (signed-in buyers, once, after the confirmation email has gone), a ticket sent to a verified account (no link: the accept token only lives in the email), and a transfer accepted (to the sender). The unread count shows in the header and the account nav. Opening a notification is a form post that marks it read and redirects only to a same-site path.
- **Exit criterion, where it's tested:** a transfer voids the old QR code and manual code (`transfers.test.ts`).
- **Not built yet:**
  - the emails the preferences control: event reminders (built in Phase 10) and news and offers (needs the unsubscribe route first, see Phase 3);
  - refund requests under the 7-day policy (Phase 6, with the organizer's side);
  - "Recommended events" from purchase history;
  - changing the account email;
  - a list of tickets waiting for you to accept: the emailed link is the only way in.

### Phase 6 notes

- **Wallet decisions** (2026-12-11): the minimum payout is ₦1,000; CronTicket pays Paystack's transfer fee, so the organizer receives the full amount requested; business days are Monday to Friday, public holidays are not counted; a newly added bank account can receive a payout only 24 hours after it was added, and adding one emails the organizer.
- **Settlement** (`features/wallet/settlement.ts`): `/api/cron/release-settlements` runs nightly at 23:05 UTC (00:05 Lagos). A sale paid on a Lagos day is released on the day `platform_settings.settlement_days` weekdays later (default 1): a pair of `release` entries, pending −X and available +X, in one transaction. The ledger's unique key makes a rerun or an overlapping run harmless, and a missed night is caught up by the next one.
- **Payout requests** (`features/wallet/payouts.ts`): verified email, a verified organizer profile, the organizer's own account past its 24-hour wait, and an amount between ₦1,000 and the available balance. The request locks the organizer's profile row, so two requests at once can't both spend the same balance. It writes `payout` entries available −X and paid_out +X; the wallet shows paid-out entries of unfinished payouts as "on its way". Cancelling is allowed only while the payout is `requested` and writes `payout_reversal` entries back to available. Approval and the Paystack transfer are Phase 8.
- **Payout accounts** (`features/wallet/accounts.ts`): the bank list comes from Paystack (`GET /bank`, banks that support transfers, cached for a day). Paystack resolves the account name, the organizer confirms it, then a transfer recipient is created; only the bank, the name, the last 4 digits and the recipient code are stored. At most 5 accounts; one linked to another organizer profile is refused; an account a payout was sent to can't be removed. Account numbers are never logged: the Paystack client logs paths without their query string.
- **Exit criterion, where it's tested:** ledger balances match hand-calculated fixtures across sales, a weekend release, a request, a cancellation and two requests at once (`tests/integration/wallet.test.ts`).
- **Scanner invites** (`features/scanner/staff.ts`, page `/organizer/events/:id/scanners`): the organizer invites by email, since door staff often have no account yet, so inviting never reveals whether an email is registered. The link (`/scanner-invites/:token`) works for 7 days or until the event ends, whichever is sooner, and only for a signed-in, verified account with the invited address; accepting adds an `event_staff` row. Up to 50 scanners and open invitations per event. Inviting, accepting, withdrawing and removing are audited. Scanners get no organizer pages: their only right is scanning that event (Phase 7). The organizer can always scan their own events.
- **Sales milestones** (`features/orders/milestones.ts`): no notification per sale. The organizer gets an in-app notification when an event passes 10, 25, 50, 100, 250, 500, 1,000 tickets and so on (×10 at each step), counting valid tickets from paid and free orders, not complimentary ones. `events.sales_milestone` records the last one announced and is only raised by a conditional update, so each goes out once, even with orders finishing at the same moment, and a refund that dips below a milestone doesn't repeat it. It's checked with the buyer's confirmation and never fails it. Low stock, payout updates and approval emails are later phases.
- **Images** (`features/media/`, `lib/cloudinary.ts`): event banners (on the event's edit page) and organizer logos (on the new `/organizer/profile` page).
  - The browser uploads straight to Cloudinary, so files never pass through Vercel. A server action first checks that the signed-in organizer owns the target (and, for a banner, that the event can be edited: draft, changes needed or live), then signs the upload. The server chooses every signed field: a new path for every upload (`cronticket/events/<id>/banner-<16 hex>`, `cronticket/organizers/<id>/logo-<16 hex>`), JPG/PNG/WebP only, `overwrite=false`, and an incoming resize (banners to 2400 px, logos to 800 px). A signature lasts an hour and the API secret never leaves the server. Because overwrite is off, replaying a signature returns the existing file unchanged (checked against Cloudinary on 2026-12-14), so nobody can swap different content into an image that has already been approved.
  - After the upload a second action stores the address. It accepts only a path of that shape for that organizer's target and builds the URL itself from the path and Cloudinary's version number, so no client-supplied URL is ever stored.
  - Cloudinary re-encodes every upload, and an HTML or SVG file renamed `.png` is refused, so data appended to an image file doesn't survive. The remaining risk is the picture itself: a fake "pay to this account" banner. That is why images are reviewed.
  - **Review:** a draft's or a changes-needed event's banner applies at once, since the whole event is reviewed when it's submitted. A new banner for a live event goes to `events.pending_banner_url`, and every new logo goes to `organizer_profiles.pending_logo_url`; buyers keep seeing the current image until an admin approves. The organizer sees "Waiting for review" and can cancel it. Removing an image applies at once, since that can't mislead anyone.
  - Files nothing points to any more (replaced, withdrawn, rejected, or superseded by an approval) are deleted from Cloudinary with CDN invalidation after the change commits. Best effort: a failure is logged and leaves a stray file, never a broken change.
  - Every change is audited with the image's address (`event.banner_*`, `organizer.logo_*`), so a scam image can be traced after it's gone.
  - `next/image` uses a custom loader (`lib/image-loader.ts`) that asks Cloudinary for `f_auto,q_auto,c_limit,w_<width>`: small files on phones, and Vercel's image optimization quota isn't used.
  - Gallery images aren't uploaded yet. A live event's text changes still apply without review; admins can suspend the event.
  - Checked against the live account on 2026-12-14: a signed upload was accepted, the resized copy was served, and the test image was deleted.
- **No payout can be requested until an organizer is verified** (Phase 8 verification review, below).

### Phase 7 notes

- **Who may scan** (`features/scanner/check-in.ts`, `scannableEvent`): the event's organizer, a scanner on its door team, or an admin, read from the database on every scan, so removing a scanner locks them out at once. Anyone else gets a 404, for the page and the API alike.
- **Check-in** (`checkIn`): a QR code is verified with the signing secret, a typed code is matched ignoring case, spaces and dashes. Then, in order: no such ticket or a forged code → *invalid*; another event's ticket → *wrong event* (with that event's title, nothing about the holder); an old token version → *invalid* ("replaced, usually by a transfer"); then one conditional update claims the ticket (still valid, not yet checked in). Not claimed → *already used* (with the time and the scanner's name) or *cancelled/refunded*. Every attempt is a `check_ins` row with the scanner and method; the partial unique index allows one admission per ticket.
- **API:** `POST /api/v1/scan` takes JSON only and refuses a foreign `Origin`, since it's authenticated by the session cookie. 90 scans a minute per scanner. `GET /api/v1/scan/:eventId/stats` feeds the counter (valid tickets, and how many are in), polled every 20 seconds while the page is visible.
- **Scanner page** (`/scan/:eventId`): the camera library (`html5-qrcode`) loads only on this page, after it renders. The back camera reads QR codes only; the same code is ignored for 4 seconds so a held-up phone isn't read twice. *Admitted* shows for under 2 seconds and scanning carries on; anything else stays until "Scan next". Results are a coloured band with an icon and one large word (white on green or red passes for large text only), with the holder, ticket type and code below. Phones vibrate (one short buzz for in, two long for a problem) and the screen is kept awake. The manual code field sits at the bottom, within thumb reach, and works without a camera.
- **`/scan`** lists published events the user organizes or scans for, until a day after they end. The account menu shows "Scan tickets" to organizers and anyone on a door team; the organizer's event page has "Open scanner" once the event is published.
- **Exit criteria, where they're tested:** duplicate scans, including three at once, admit once; another event's ticket is refused (`tests/integration/check-in.test.ts`). One-handed use on a mid-range Android: the layout was checked at 360 px in Chrome with a simulated camera; it still needs a real phone at a real door.
- **Not built:** offline scanning (a v1 decision, see §8); a sound on result (vibration only).

### Phase 8 notes

- **Decisions** (2026-12-11):
  - no two-factor sign-in; admin accounts are hardened instead (§4, 2026-12-14);
  - payouts take two steps, approve and then send, and a second admin can do the sending;
  - an admin refund returns the ticket price only (the service and processing fees are kept) and takes the organizer's share back from their balance;
  - buyers can request a refund under an event's 7-day policy, and admins approve or decline it.
- **Users** (`features/admin/users.ts`, `/ocean/users`):
  - search by name or email (LIKE wildcards are escaped), filter by role or suspension;
  - **Suspending** sets `banned` and deletes every session; Better Auth's admin plugin refuses a banned user's sign-ins, by password or Google. Tickets, orders and events are untouched.
  - **Admin access** can be granted to attendees only (organizer accounts keep their role, see §4) and is removed back to attendee. Either change signs the user out.
  - An admin can't act on their own account, can't suspend another admin without removing their access first, and can't remove the last admin (the admin rows are locked while checking).
  - Each action writes an audit row, shown on the user's page.
- **Event review** (`features/admin/events.ts`, `/ocean/events`):
  - The queue lists events waiting for review, oldest submission first; the same page searches all events by title and status. Each event has a preview exactly as buyers will see it.
  - Decisions move one status to the next, guarded in the update so two admins can't both decide: approve (waiting → live; `published_at` is set the first time only; refused once the start date has passed), reject (waiting → changes needed), suspend (live → suspended, also unfeatured), reinstate (suspended → live).
  - Rejecting and suspending need a note, stored in `events.review_note`, emailed to the organizer and shown on their event page; going live clears it. The email is sent after the change commits and a failure is only logged.
  - Suspending is also how an inappropriate event is removed: it leaves the public site and stops selling (both already require `published`), and tickets already sold stay valid. Admins don't edit listings; they reject or suspend with a note and the organizer changes it.
  - Featuring (live events only) puts an event in the homepage's Featured row. Each change refreshes the cached listings, the event page and the organizer's page.
- **Payouts** (`features/admin/payouts.ts`, `/ocean/payouts`):
  - The default view is the work to do (waiting for approval, approved, sending), oldest first.
  - **Approve** (requested → approved) is refused if the organizer is no longer verified. **Send** (approved only) claims the payout as `processing`, then calls Paystack `POST /transfer` from the Paystack balance. **Reject** (requested or approved, with a note) returns the money. Each writes an audit row.
  - The transfer reference is `ct-payout-<payout id>`, because Paystack accepts only lowercase letters, digits, `-` and `_`; the `PO-…` reference stays what organizers see. The same payout always sends the same reference, so Paystack refuses to pay it twice.
  - If the send fails on our side, Paystack is asked whether it has the transfer anyway (a timeout after it was accepted); if not, the payout goes back to approved and can be sent again.
  - Paystack's answer decides the outcome: `success` → paid; `failed`, `abandoned`, `rejected`, `blocked` or `reversed` (even after paid) → failed; `pending` or `otp` → stays sending. A failed or rejected payout writes `payout_reversal` entries (paid_out −X, available +X); the ledger's unique key allows only one per payout.
  - `transfer.success`, `transfer.failed` and `transfer.reversed` webhooks only carry the reference: the status is always re-read from `GET /transfer/verify/:reference`. A payout still sending can also be checked by hand ("Check with Paystack").
  - The organizer is emailed and notified in-app when a payout is paid, fails or is rejected. If that message fails, the error is only logged; the payout change stands.
  - **Transfer OTP must be off** in the Paystack dashboard (Settings → Preferences): with it on, every transfer waits for a code sent to the business phone and the payout sits in "sending" with a note saying so.
- **Refunds** (`features/refunds/`, `/ocean/refunds`):
  - An admin refunds a whole order, found by its reference. The buyer gets the ticket price after discount (`subtotal − discount`) through a Paystack partial refund; the service and processing fees are kept. Free (fully discounted) orders are cancelled with no money moving; complimentary orders can't be refunded.
  - The order row is locked while checking, so one order can't be refunded twice at once. Its valid tickets become `refunded` immediately, with `token_version` bumped, so the QR codes stop working while the money is on its way. Refunded tickets aren't put back on sale.
  - `refund.processed` marks the order refunded and posts a `refund` ledger entry of minus the order's sale amount to **available**, once per refund. If the sale was still pending, the next release brings it to available and the two cancel out. Available can go negative, which blocks payouts until new sales cover it. When the organizer absorbed the commission, the buyer still gets the whole ticket price back and the platform loses its commission on that order.
  - If Paystack doesn't answer, the refund stays pending and is **not retried**: Paystack allows several partial refunds of one payment, so a retry after a timeout could pay twice. The admin checks the Paystack dashboard; if no refund is there, "Mark as failed" frees the order to be refunded again. `refund.failed` also leaves the order refundable; in both cases the tickets stay cancelled.
  - **Buyer requests** are made from the order link (it works for guests), only under the 7-day policy, more than 7 days before the event starts, and only if no ticket on the order has been checked in or given away. Admins approve (which runs the refund) or decline with a note, which is emailed; a declined buyer can ask again. The buyer is emailed when a refund starts.
- **Transactions** (`features/admin/transactions.ts`, `/ocean/transactions`):
  - Every Paystack attempt, newest first, 50 per page; an order can have several. Search by order reference, payment reference or buyer email (LIKE wildcards escaped). Views: all, paid, not paid (pending, failed, abandoned: Paystack's failures stay pending until the expiry job marks them abandoned) and needs review (orders whose payment didn't match, or that were paid after selling out).
  - "Check with Paystack" on an attempt that isn't settled runs the same `fulfilPayment` as the webhook: it verifies with Paystack and can't issue tickets twice. It's audited with its outcome. Paid orders link to the refund form.
- **Platform settings** (`features/admin/settings.ts`, `/ocean/settings`):
  - Commission (percentage + flat amount per paid ticket) and settlement days, stored in `platform_settings` with who changed them. The form takes a percentage, naira and days; the guard rails are 20%, ₦10,000 and 1–10 business days. Settlement can't go below 1, because Paystack settles to CronTicket the next business day. Each save is audited with the values before and after.
  - A new commission applies to every new checkout at once; orders keep the rate they were sold at. A new settlement period also applies to sales still pending, because the release job reads it on every run. Paystack's fee schedule (`paystack_fee`) isn't editable: it follows Paystack's published rates.
  - Categories can be added (to the end of the list), renamed (the slug, and so `/events?category=` links, stays the same), reordered and hidden. Hidden categories leave the search filters and the event form; events already in them keep them, and nothing is deleted. One category always stays visible. The cached category list is tagged `events`, so changes show at once.
  - Featured events are listed with an Unfeature button; featuring is done from an event's review page.
- **Overview** (`features/admin/overview.ts`, `/ocean`):
  - "Needs attention" lists every non-empty queue with its count and a link: events to review, payouts to approve, send or still sending, refund requests, refunds to check in Paystack (never confirmed, or failed and not redone) and orders needing review.
  - For 7, 30 or 90 days or all time, on Lagos days: CronTicket's commission (the headline), gross ticket sales after discounts, orders, tickets and a daily chart with a table view. Paid, non-complimentary orders only; refunded orders drop out, as in the organizer's analytics. "Refunded to buyers" counts refunds Paystack confirmed in the period.
  - "Owed to organizers" is the pending and available ledger balances plus payouts requested but not yet sent: what the Paystack balance has to cover.
- **Admin sign-in** (`/ocean/login`, `features/admin/sign-in.ts`): a password-only page for the one admin account named by `ADMIN_EMAIL`. Underneath it is an ordinary Better Auth password sign-in (with "remember me" off, so the browser forgets the session when it closes), so sessions, the 12-hour limit and the audit log work as for any admin. Server-side calls skip Better Auth's rate limiter, so the action has its own: 5 tries a minute per IP, failing closed if Redis is down. It refuses to sign in anyone if `ADMIN_EMAIL` isn't an admin. Without `ADMIN_EMAIL` the page is a 404; signed-out visitors still get a 404 for everything else under `/ocean`. Admins can also sign in at `/login`. The admin pages live in the `app/ocean/(panel)` route group so the login page sits outside the admin gate.
- **Organizer verification** (`features/organizers/verification.ts`, `features/admin/verifications.ts`, `/ocean/verifications`):
  - The organizer sends one government ID (NIN slip, driver's licence, passport or voter's card) from `/organizer/profile#verification`. Nothing else is asked for (decided 2026-12-14); `documents` stays a list so more kinds can be added later.
  - The ID goes straight from the browser to Cloudinary as a private (`type=authenticated`) file at `cronticket/verifications/<organizer id>/<kind>-<16 hex>`. JPG, PNG, WebP or PDF, up to 10 MB, never overwriting. On submit the server checks every path belongs to that organizer and kind, then asks Cloudinary's Admin API whether the file exists as a private file, and reads its format and page count. Submitting is refused while a review is pending or once verified.
  - Private files have no public address: a plain URL is 404, an unsigned one 401 (checked 2026-12-14). Admins see them through `/ocean/verifications/<id>/document?n=&page=`, a route that returns 404 to anyone but an admin, fetches a signed Cloudinary URL server-side and returns the page as a JPEG with `Cache-Control: private, no-store`. The signed URLs don't expire, so they never leave the server. PDFs are drawn as images page by page, so no admin opens the PDF itself, and Cloudinary refuses to serve raw PDFs from this account anyway.
  - Approve sets the profile to verified (which opens payouts and shows the verified badge on public pages); reject needs a reason. Both only act on a pending submission, are audited (`organizer.verified`, `organizer.verification_rejected`), and tell the organizer by email and in-app (`verification_update`). After a rejection the organizer sees the reason and can send new documents.
  - Documents are kept after a decision, as the record of what was checked. There is no "revoke verification" yet; suspending the account stops a bad organizer meanwhile.
- **Images** (`features/admin/images.ts`, `/ocean/images`): new logos and new banners for live events, current and new side by side, with a link to the full uncropped file. Approving checks the waiting image is still the one the admin saw (the organizer may have uploaded another since) and refuses otherwise, so nobody can approve an image they haven't looked at. Rejecting takes a reason that goes to the organizer as an in-app notification (`image_review`); their current image stays. Both are audited, and the overview counts the queue.
- **Audit log** (`features/admin/audit.ts`, `/ocean/audit`): every audit row, newest first, 50 per page, with readable action names. Filter by area (users, events, money, settings), by who did it (name or email) and by record ("history" shows everything done to one target). Rows with no actor were automatic (webhooks). Nothing in the metadata is sensitive: bank accounts appear as their last 4 digits only.

### Phase 9 notes

- **How it works** (`features/embed/`, `app/embed/`, `public/embed.js`): the organizer pastes `<div data-cronticket-event="<slug>" data-theme="light|dark">` and `<script src="<app>/embed.js" async>`. The script puts an iframe of `/embed/<slug>` in the div; the page inside reports its height with `postMessage` (`cronticket:resize`, height only, so sent to any origin) and the script sizes the frame, accepting the message only from the CronTicket origin and from its own frame. Plain ES5, no dependencies.
- **Pages:** `/embed/<slug>` shows the event in one line and the same ticket picker as the event page (live stock, presale codes). `/embed/<slug>/checkout/<hold>` has the hold timer, order summary, promo codes and buyer details. Their own layout: no site header, not indexed. Unknown or unpublished events show "Tickets aren't available here".
- **Embed checkout is guest-only:** a frame on another site gets no CronTicket cookies in most browsers, so it never reads a session and orders have no user.
- **Who owns a hold:** the site uses the `ct_hold` cookie; the embed can't, so its checkout URL carries `key = HMAC(BETTER_AUTH_SECRET, "embed-hold:<hold id>")` (`features/embed/hold-key.ts`). Derived, not stored. The host page can't read a cross-origin frame's URL. Holding, checkout and release refuse a wrong key. Anyone who got the key within the 12-minute hold could only pay for those tickets.
- **Paying:** the details are submitted in the frame (same `startCheckout`, prices from the server). A blank tab opens during the click, since browsers block tabs opened later, and is sent to Paystack when the action answers, or closed if it failed; Paystack's tab has no `opener`. If the tab was blocked, the frame offers a link. Paystack returns the buyer to `/checkout/result` in that tab, which confirms the payment as usual. The frame asks `/api/v1/orders/:reference/status` every 3 seconds while visible, using the order link key, and shows "You're going!" with a link to the tickets (new tab) once paid. Free orders skip Paystack. Reopening the checkout after paying shows the tickets.
- **Theme:** `?theme=light|dark`, else the visitor's device. An inline script in the embed layout sets the class before the page paints and stores the choice where next-themes reads it, so it doesn't flip on hydration. (Reading the path in the root theme provider would make every dynamic page suspend under Cache Components.)
- **Framing** (`next.config.ts`): every page except `/embed/*` sends `frame-ancestors 'none'` and `X-Frame-Options: DENY`, so no site can frame a sign-in or checkout page to trick clicks. Any site may frame the embed (decided 2026-12-15): the money still goes through Paystack to the organizer, so a copied box can't divert it.
- **Organizers** get the code, a theme choice, a copy button and a live preview at `/organizer/events/<id>/embed`.
- **Checked** 2026-12-15 on a plain HTML page served from another port: the box loads with live stock, sizes itself, both themes work; `/ocean/login` refused to load in a frame. Not yet checked end to end in a browser: holding, paying in the new tab and the frame picking up the result (needs a test purchase).
- Dropped from the plan: `GET /api/v1/events` and `/availability`. The embed renders on the server like the site, so nothing calls them.

### Phase 10 notes

- **Nightly jobs** (`app/api/cron/[task]`, times in UTC, Lagos is +1; each is safe to run twice):
  - `reconcile-inventory` (03:00, `features/reservations/reconcile.ts`): sets each live event's Redis counter to Postgres's unsold units minus the units in live Redis holds, in one Lua script that sweeps expired holds first. Corrections are logged as warnings. Counters that don't exist stay absent. An event with an order or tier change in the last 15 minutes is skipped that night, because a sale writes Postgres then Redis and a count taken between them would be off. Postgres never sells past a tier's quantity whatever Redis says; this keeps "tickets left" honest.
  - `resend-confirmations` (05:00, `features/orders/confirmation.ts`): paid orders with no `confirmation_sent_at`, paid between 10 minutes and 7 days ago, 50 a night, through the same claim as the first send.
  - `event-reminders` (07:00, `features/orders/reminders.ts`): one email per paid order for events starting 12 to 36 hours later, so consecutive days cover every start time once. Claimed with `orders.reminder_sent_at` (migration 0013) and released if the send fails. Skips account holders who turned reminders off; guests always get it. Goes to the buyer only: someone given a ticket by transfer isn't reminded.
  - Vercel Hobby runs crons once a day, within the hour.
- **Security headers** (`next.config.ts`), on every response: HSTS (two years, subdomains, no preload until the final domain is settled), `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` (order and ticket links carry keys), `Permissions-Policy` (camera for the scanner only).
- **Content Security Policy** (enforced): our origin plus Cloudinary (images; browser uploads to `api.cloudinary.com`), Google Maps' venue frame, and form hand-offs to `checkout.paystack.com` and `accounts.google.com`; `object-src 'none'`, `base-uri 'self'`. Scripts and styles allow `'unsafe-inline'`: a nonce needs every page rendered per request, which Next says is incompatible with the cached page shells (PPR). Every page but `/embed/*` adds `frame-ancestors 'none'` and `X-Frame-Options: DENY`. A new third-party script, image host, frame or form target must be added here or the browser blocks it. Checked 2026-12-15 in headless Chrome on the home, explore, event, organizers, login, register, admin login, refund policy and embed pages: nothing refused.
- **`/.well-known/security.txt`** points to `/contact`, with Expires a year after each deploy.
- **Audit** (`pnpm audit`, 2026-12-15): no high or critical. One moderate (esbuild, via drizzle-kit's loader: the dev server only) and one low (minimatch, in lint and shadcn tooling); neither ships to production.
- **Rate limits** reviewed: sign-in and sign-up 5 a minute per IP, reset and verification emails 3 per 5 minutes, admin sign-in 5 a minute, plus checkout, holds, downloads and organizer writes. Limits are per IP, not per account, so a slow guess spread over many addresses isn't stopped; passwords must be at least 8 characters.
- **Email before the Resend key:** in production without `RESEND_API_KEY`, `sendEmail` logs a warning and returns as if sent, so confirmations and reminders are marked sent. Orders from before the key is added never get their email.
- **Information pages** (`app/(public)`): `/about`, `/help`, `/contact`, `/terms`, `/privacy`, sharing `components/shared/info-page.tsx` with `/refund-policy`. The support email, the operator's legal name and the legal pages' date live in `lib/site.ts` (`SUPPORT_EMAIL`, `LEGAL_NAME`, `LEGAL_UPDATED`): change `LEGAL_UPDATED` with every edit to Terms or Privacy. Help reads the commission, settlement days and minimum payout from the live settings, so it can't go stale. Terms and Privacy are a plain-language first draft (NDPA 2023): **a lawyer should review them before launch.** Privacy promises to keep ID documents up to a year after an organizer account closes and order records six years; nothing deletes them automatically yet.
- **Deleting an account** (Better Auth's `/delete-user`, `user.deleteUser` in `server/auth.ts`): buyers only, from Settings, with their password (a Google-only account needs a sign-in within the last day, Better Auth's `freshAge`). `features/account/deletion.ts` refuses organizers and admins (support closes those), anyone with check-ins (`check_ins.scanned_by` restricts), and holders of valid tickets for events not yet ended. Orders, payments and tickets stay with `user_id`/`owner_user_id` set null and their buyer details kept; the guest order link in the confirmation email still opens them. Logged as `user.deleted`; 5 attempts a minute per IP.
- **Load tests:** besides Phase 4's 200 holds on 50 tickets (real Upstash) and the repeated payment confirmation, two rush tests: 25 payments landing at once for a 10-ticket tier issue exactly 10 orders and refund 15 (the case where Redis let too many through; removing the `sold_count` guard makes it fail), and 20 checkouts on a 5-use promo code get exactly 5. They run on PGlite, which takes one query at a time, so they prove the logic rather than Postgres row locking; both guards are single conditional `UPDATE`s, which Postgres re-checks after waiting on the row lock.
- **Lighthouse** (2026-12-15, mobile, live site). PageSpeed Insights refused keyless requests (429), so it ran locally over a pipe (`puppeteer-core` + `lighthouse`, outside the project). This machine benchmarks at ~900, so CPU slowdown was 2× rather than 4×; its connection is unsteady (the same cached page took 1–8 s), so timings are rough. Accessibility, best practices and SEO were 98–100 on home, explore, an event, an organizer and Help; performance 84 home, 95 Help, 71 organizer, 61 explore, 52 event. Fixed: explore's first card image waited ~3 s to start (now `loading="eager"` + `fetchPriority="high"`; `priority`/`preload` can't help because pages stream, so a `<head>` preload is too late), explore's heading order (hidden "Results" `h2`), and a 0.064 layout shift on event pages (the "Share" button appeared after hydration and rewrapped the row; it now always shows and copies the link where there's no share sheet). Lighthouse's "no meta description" on event and organizer pages is its headless user agent getting streamed metadata in `<body>`; WhatsApp, Facebook and PageSpeed's own agent get it in `<head>`.

---

## 10. Open questions

None. Decided on 2026-12-09: commission 4.5% + ₦100 per paid unit, the organizer chooses who pays it; payouts on request, next business day; per-event refund policy. Decided on 2026-12-01: QStash is approved; table tiers issue separate tickets; SMS, WhatsApp and push are deferred; recurring events become a series of linked event pages.
