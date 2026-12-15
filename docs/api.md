# CronTicket HTTP API

The site's own forms don't use these routes: they call **server actions** (one per feature, in
`src/features/<feature>/actions.ts`), each validated with Zod, authorized and rate-limited. The routes
below are for everything else: Paystack, scheduled jobs, the scanner, file downloads, the embed and
uptime checks. See `docs/architecture.md` §5 for why the split exists.

## Conventions

**JSON envelope** (`src/lib/api-response.ts`). Every JSON route answers in one shape:

```json
{ "data": { "...": "..." }, "meta": { "requestId": "6f1c…" } }
```

```json
{ "error": { "code": "NOT_FOUND", "message": "Order not found.", "requestId": "6f1c…", "fields": { "promoCode": ["Fully used."] } } }
```

`fields` appears only on validation errors. Every response carries `X-Request-Id` (search the logs for
it) and `Cache-Control: private, no-store`. Messages are safe to show to people; an unexpected error is
logged in full and answered as `INTERNAL` with no detail.

| `code` | Status | Meaning |
|---|---|---|
| `VALIDATION_ERROR` | 422 | The input was wrong; `fields` says where |
| `UNAUTHENTICATED` | 401 | Not signed in, or a bad webhook signature |
| `FORBIDDEN` | 403 | Signed in but not allowed |
| `NOT_FOUND` | 404 | Missing, or not yours (the two look the same on purpose) |
| `CONFLICT` | 409 | The state doesn't allow it (sold out, already refunded…) |
| `RATE_LIMITED` | 429 | Too many requests; wait and retry |
| `INTERNAL` | 500 | A bug; the request id is in the logs |
| `UPSTREAM` | 502 | Paystack or Cloudinary didn't answer |
| `UNAVAILABLE` | 503 | A dependency is down |

**Authentication.** Signed-in routes use the Better Auth session cookie, so they only work from the
CronTicket site itself. Guest order routes use the order link's `key` (an HMAC of the reference; only
its hash is stored). Webhooks and jobs use their provider's signature.

**Rate limits** are in Upstash Redis and **fail closed**: if Redis is down, limited routes refuse rather
than run unchecked. The view counter is the exception and simply skips the count.

**Versioning.** Routes under `/api/v1/` keep their shape; a breaking change gets `/api/v2/`.

## Public

### `GET /api/health`

Uptime check. Pings Postgres and Redis.

- `200 { data: { database: "ok", redis: "ok" } }`
- `503` with `"down"` against the failing one (the failure is logged).

Vercel Cron also calls it daily at 06:00 UTC, which keeps the free Supabase and Upstash projects from
pausing for inactivity.

### `POST /api/v1/events/:id/views`

The event page's view beacon (`navigator.sendBeacon`), counted toward Trending. No body. Always `204`,
even on bad input or failure, because a visitor must never see it fail. 60 a minute per IP; one view
per IP per event per day.

### `GET /api/newsletter/confirm?email=&token=`

The link in the newsletter confirmation email. Redirects (`303`) to `/newsletter?status=confirmed` or
`?status=invalid`.

### `GET /.well-known/security.txt`

Security contact (RFC 9116): points to `/contact`, and expires a year after each deploy.

## Guest orders (order link key)

### `GET /api/v1/orders/:reference/status?key=`

The embed polls this every 3 seconds while the buyer pays in another tab. It only reads the database:
Paystack is consulted by the webhook and the result page, never from here.

- `200 { data: { status } }`, where `status` is one of `pending`, `paid`, `failed`, `expired`,
  `refunded`, `partially_refunded` or `needs_review`.
- `404` for an unknown reference or wrong key. 40 a minute per order (not per IP: buyers on one mobile
  network share an address).

### `GET /api/v1/orders/:reference/tickets.pdf?key=`

Every valid ticket on the order that hasn't been given away, as one PDF rendered on demand (never
stored). `409` if the order isn't paid or has no valid tickets. 20 per 10 minutes per IP.

## Signed-in users (session cookie)

### `GET /api/v1/tickets/:id/pdf`

One ticket the signed-in user owns, as a PDF. Anyone else's ticket is `404`. `409` if it's no longer
valid. 30 per 10 minutes per user.

### `GET /api/v1/organizer/events/:id/attendees.csv`

The event's attendee list as CSV, for its own organizer only. Takes the same filters as the attendees
page (query string). Columns: ticket code, attendee, attendee email, ticket type, status, checked in,
order, buyer, buyer email, buyer phone, complimentary, ordered (times in the event's timezone). It holds
buyers' contact details, so it's never cached. 30 per 10 minutes per user.

### `POST /api/v1/scan`

Checks a ticket in. For the event's organizer, its scanner staff and admins.

The body must be `Content-Type: application/json`. A request from another origin is refused (`403`), so
another site can't use a scanner's cookie.

```json
{ "eventId": "<uuid>", "method": "qr", "token": "CT1.…" }
{ "eventId": "<uuid>", "method": "manual", "code": "7KQ2M9XD" }
```

`200 { data: <result> }`, where the result is one of:

| `result` | Extra fields | When |
|---|---|---|
| `admitted` | `ticket { holderName, tierName, code }`, `checkedInAt` | First scan of a valid ticket |
| `already_used` | `ticket`, `checkedInAt`, `checkedInBy` | Scanned before |
| `cancelled` | `ticket`, `reason` | Refunded or cancelled |
| `wrong_event` | `eventTitle` | A ticket for another event |
| `invalid` | `reason` | Forged, damaged, unknown code, or a replaced QR (after a transfer) |

A typed code is 8 characters and is accepted in any case, with spaces or dashes. Every scan is recorded in `check_ins`. Two gates scanning one ticket at once admit it once. 90 a minute
per user. `404` if the user can't scan this event.

### `GET /api/v1/scan/:eventId/stats`

The scanner's counter: `200 { data: { checkedIn, total } }` over valid tickets. 60 a minute per user.

## Admins

### `GET /ocean/verifications/:verificationId/document?n=&page=`

One page of an organizer's ID document as a JPEG, fetched server-side from Cloudinary's private storage.
`n` is the document's index (0–9) and `page` the page number (1–50). Anyone who isn't an admin gets a
plain `404`. `Cache-Control: private, no-store`. Not JSON.

## Machine callers

### `POST /api/webhooks/paystack`

Paystack's event callback. Set it in Paystack → Settings → API Keys & Webhooks to
`https://<domain>/api/webhooks/paystack`.

- The `x-paystack-signature` header (HMAC-SHA512 of the raw body with the secret key) must match, or the
  request gets `401` and is logged.
- **Handled:** `charge.success` issues the tickets, but only after re-verifying the payment with
  Paystack, so a forged event can't create any. `refund.processed` and `refund.failed` settle a refund.
  `transfer.success`, `transfer.failed` and `transfer.reversed` settle a payout, after re-reading its
  status from Paystack. Other events are acknowledged and ignored.
- Each event is recorded once in `webhook_events`, and every handler is safe to run twice.
- `200 { data: { received: true } }`. Any error answers 5xx, so Paystack retries.

### `POST /api/jobs/:job`

QStash deliveries. The only job is `release-reservation` (`{ "reservationId": "<uuid>" }`), scheduled at
checkout for when the hold ends: it expires the unpaid order, returns the stock and gives back any promo
code use, unless the payment went through. The `upstash-signature` must be valid for this exact URL, or
the answer is `404`. Errors answer 5xx, so QStash retries.

### `GET /api/cron/:task`

Vercel Cron (`vercel.json`) sends `Authorization: Bearer <CRON_SECRET>`; anything else, and every call
while `CRON_SECRET` is unset, gets `404`. Each task is safe to run twice. Times are UTC (Lagos is UTC+1).

| Task | When | What it does | Answer |
|---|---|---|---|
| `release-settlements` | 23:05 | Moves organizers' sales past the settlement days from pending to available | `{ released }` |
| `flush-views` | 23:30 | Saves each day's view counts from Redis to Postgres (every day still in Redis, so a missed night catches up) | `{ saved }` |
| `reconcile-inventory` | 03:00 | Re-syncs Redis stock with Postgres | counts |
| `resend-confirmations` | 05:00 | Retries confirmation emails that failed | `{ retried }` |
| `event-reminders` | 07:00 | Emails ticket holders the day before | `{ sent }` |

## Sign-in (Better Auth)

`/api/auth/*` belongs to Better Auth (`src/server/auth.ts`): sign up, sign in, Google, sign out,
email verification, password reset and change, sessions, account deletion and the admin plugin. Its
limits are per IP:

| Endpoint | Limit |
|---|---|
| `/sign-in/email`, `/sign-up/email`, `/change-password`, `/delete-user` | 5 a minute |
| `/request-password-reset`, `/send-verification-email` | 3 per 5 minutes |
| everything else | 100 a minute |

## Embed

`/embed.js` is the loader that organizers paste on their own sites:

```html
<div data-cronticket-event="<event-slug>" data-theme="light"></div>
<script src="https://<domain>/embed.js" async></script>
```

It frames `/embed/<slug>`, which can be framed by any site. Every other page refuses framing. See
`docs/architecture.md` (Phase 9 notes).
