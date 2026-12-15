# CronTicket runbook

What to do when something goes wrong, and how to do the routine jobs. Each section starts with the
symptom. Steps are in order: stop at the first one that fixes it.

`<domain>` means the live address (now `cronticket.vercel.app`).

## Where to look first

| Place | What it tells you |
|---|---|
| `https://<domain>/api/health` | `"ok"` or `"down"` for the database and Redis |
| Admin overview, `/ocean` | **Needs attention**: events to review, payouts, refunds to check, orders needing review |
| `/ocean/transactions` | Every payment attempt. Search by order reference, payment reference or buyer email |
| `/ocean/audit` | Who did what, and what happened automatically |
| Vercel → project → **Logs** | Errors. Every API error has a request id; search the logs for it |
| Vercel → project → **Deployments** | What's live, and the way back to an earlier version |
| Paystack dashboard | The truth about money: payments, refunds, transfers, balance |
| Supabase / Upstash dashboards | Database and Redis status, usage and limits |

Logs never contain card details, passwords, tokens or bank account numbers (only the last 4 digits).
Don't paste a buyer's personal details into chat tools or tickets either.

## The site is down or very slow

1. Open `/api/health`.
   - **No answer at all:** check Vercel → Deployments. If the newest deployment failed or broke the
     site, use **Instant Rollback** to the previous one (see "Undoing a bad release").
   - **`database: "down"`:** open Supabase. A free project pauses after a week without use (the daily
     health ping should prevent that); press **Restore**. Also check the plan's limits.
   - **`redis: "down"`:** open Upstash and check the database and its limits. While Redis is down,
     **checkout refuses new ticket holds on purpose**, so nothing can be oversold, and rate-limited
     actions (admin sign-in, downloads, scanning) refuse too.
2. Check status.vercel.com, status.supabase.com and status.upstash.com.
3. If only some pages fail, search Vercel Logs for the error and note the request id.

## A buyer paid but has no tickets

1. Find the order in `/ocean/transactions` by their email or the Paystack reference from their bank
   alert.
2. If the attempt isn't settled, press **Check with Paystack**. This asks Paystack and issues the tickets
   if the payment went through. It can't issue them twice.
3. If the order shows **paid**, the tickets exist. The buyer can:
   - open the link in their confirmation email;
   - or create an account (or sign in) with the **same email** and confirm it: guest orders join the
     account and show under **My tickets**.

   A confirmation email that failed is retried by the nightly job (05:00 UTC).
4. If it shows **needs review**, see the next section.

Paystack's notification to the site (the webhook) is retried by Paystack for several hours, and the
page buyers return to also checks with Paystack, so this case should be rare.

## An order "needs review"

The money arrived but the tickets weren't issued. There are two causes:

- **Sold out while they paid** (their hold ran out, and others bought the last tickets). The site already
  started a **full refund** automatically. Check `/ocean/refunds`; nothing else to do.
- **The amount didn't match** what the order should cost. Compare the order with the payment in the
  Paystack dashboard. If it looks like tampering, refund it from the Paystack dashboard and don't issue
  tickets.

## A refund is stuck

Shown as "to check in Paystack" on `/ocean`.

1. Open the payment in the Paystack dashboard → **Refunds**.
2. **Paystack has the refund:** wait. Paystack's confirmation updates the order to refunded.
3. **Paystack has no refund:** press **Mark as failed** in `/ocean/refunds`, then refund the order again.

The site never retries a refund by itself, because Paystack allows several partial refunds of one payment
and a retry after a timeout could pay the buyer twice. The tickets stay cancelled either way.

## A payout is stuck on "sending"

1. Paystack → Settings → Preferences: **transfer OTP must be off**. With it on, every transfer waits for
   a code sent to the business phone.
2. On `/ocean/payouts`, press **Check with Paystack** on the payout.
3. Check the Paystack balance covers it. The overview's "Owed to organizers" shows what it has to cover.
4. A failed transfer returns the money to the organizer's available balance automatically. Fix the cause
   (wrong account, balance), and the organizer can request again.

## Emails aren't arriving

1. In Vercel → Settings → Environment Variables, check `RESEND_API_KEY` is set. Without it, **no email
   is sent**: sign-up confirmation, password reset, tickets, scanner invites. Only the subject is logged.
2. `EMAIL_FROM` must use a domain verified in Resend. Until then, Resend only delivers to your own
   address.
3. In the Resend dashboard → **Emails**, see whether it was sent, bounced or marked as spam.
4. Confirmation emails that failed are retried nightly. Orders placed **before** the Resend key was added
   never get theirs: those buyers can see their tickets by signing up with the same email and confirming
   it.

## Problems at the gate (scanning)

- **Scanning needs internet.** Without it, the scanner says "No connection. This ticket was not checked
  in". Nothing is admitted by mistake.
- **Before doors open**, have the organizer export the attendee list (event → Attendees → **Export
  CSV**) as a backup.
- **Camera blocked:** allow the camera in the phone's browser settings, or type the 8-character code
  printed under the QR.
- **"This QR code was replaced":** the ticket was transferred, and only the new holder's code works.
- **"Already used":** the screen shows when, and by whom. Check the person's ID against the name on the
  ticket.
- **Scanner can't open the event:** they must be signed in with the **same email** the invite went to,
  with that email confirmed, and open the invite link once.

## Ticket counts look wrong

Stock is held in Redis for speed, and Postgres has the final say: a sale can never go past the
quantity. A nightly job (03:00 UTC) re-syncs the two. To run it now, open Vercel → Settings → **Cron
Jobs** and press **Run** on `/api/cron/reconcile-inventory`. Every nightly job is safe to run twice.

## A bad event or organizer

- **Event:** `/ocean/events` → the event → **Suspend**, with a note. It leaves the site and stops
  selling at once. Tickets already sold stay valid; refund them from `/ocean/refunds` if needed.
- **Person:** `/ocean/users` → **Suspend**. This signs them out everywhere and blocks sign-in. Their data
  is kept.
- **Image:** new banners and logos wait in `/ocean/images` until approved.

## Undoing a bad release

1. Vercel → Deployments → the last good deployment → **Instant Rollback**. The site is back in seconds.
2. **Database changes are not undone** by a rollback. That's why migrations only ever *add* things
   (new tables or columns), so the previous version still works.
3. Fix the problem in code, run the checks (`pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`),
   and push again.

## Changing a database (migrations)

The `DATABASE_URL` in `.env.local` points at the **live** database, so `pnpm db:migrate` and
`pnpm db:seed` change the live site.

1. Change `src/db/schema/`, run `pnpm db:generate`, and read the SQL it writes in `drizzle/`.
2. Only additive changes: add, never rename or drop, in the same release.
3. Apply the migration (`pnpm db:migrate`), check the site still works, **then** push the code that
   needs it. Never chain these steps in one command.
4. **Never** run `pnpm db:seed` against the live database: it adds demo events.

## A secret leaked or must change

After changing any variable in Vercel → Settings → Environment Variables, **redeploy**: Deployments →
latest → Redeploy. A changed variable only applies to new deployments. Update `.env.local` too.

| Secret | How to change it | What happens |
|---|---|---|
| `PAYSTACK_SECRET_KEY` | Paystack → Settings → API Keys → generate a new secret key | Nothing visible. Webhooks are signed with the new key from then on |
| Database password (`DATABASE_URL`, `DIRECT_DATABASE_URL`) | Supabase → Database → reset password | The site fails until the new value is deployed |
| `UPSTASH_REDIS_REST_TOKEN` | Upstash → database → reset token | Active ticket holds are kept |
| `QSTASH_*` | Upstash → QStash → roll signing keys | Change all three together |
| `CLOUDINARY_API_SECRET` | Cloudinary → API Keys → new key | Upload signatures change; nothing stored breaks |
| `RESEND_API_KEY`, `GOOGLE_CLIENT_SECRET`, `CRON_SECRET` | Their dashboards (`CRON_SECRET`: any new random value) | Nothing visible |
| `BETTER_AUTH_SECRET` | New random value (see `.env.example`) | **Everyone is signed out.** Order links already emailed keep working, but links the site builds for older orders (the "View tickets" links in My orders, reminders) stop matching. Embed checkouts in progress fail. **Only change it if it leaked** |
| `TICKET_SIGNING_SECRET` | New random value | **Every QR code ever issued stops working.** Codes are drawn fresh from the secret, so buyers must reopen their order page or re-download the PDF before the event. Only if it leaked, and never close to an event |

Admin password: change it at `/account/settings` while signed in, or use "Forgot your password?" at
`/login` (needs the Resend key). Changing it signs out other sessions.

## Going live with Paystack (launch day only)

1. In Paystack, complete business verification and get the **live** secret key (`sk_live_…`).
2. Vercel → Environment Variables → set `PAYSTACK_SECRET_KEY` to the live key (Production) → Redeploy.
3. Paystack (live mode) → Settings → API Keys & Webhooks → webhook URL
   `https://<domain>/api/webhooks/paystack`.
4. Turn transfer OTP off in live mode too.
5. Buy one real ticket, check it arrives and scans, then refund it from `/ocean/refunds`.

The app refuses a live key outside production, and test keys never move real money.

## Routine

| When | What |
|---|---|
| Daily | `/ocean` → Needs attention: events to review, payouts, refunds, orders needing review |
| Daily (automatic) | 23:05 settlements released · 23:30 views saved · 03:00 stock re-synced · 05:00 failed emails retried · 06:00 health ping · 07:00 event reminders (UTC) |
| Weekly | Vercel Logs for errors. Supabase, Upstash, Vercel and Cloudinary usage against plan limits |
| Every few months | `pnpm audit`. Redeploy at least yearly so `security.txt` doesn't expire |
| Before launch | A lawyer reviews `/terms` and `/privacy` |
| A year after an organizer closes their account | Delete their ID documents in Cloudinary (`cronticket/verifications/<organizer id>/`), as the Privacy page promises |
