# CronTicket

Event discovery and ticketing for Nigeria and West Africa. **Discover. Book. Attend.**

- Architecture, data model and every settled decision: [`docs/architecture.md`](docs/architecture.md)
- HTTP routes (webhooks, jobs, scanner, downloads): [`docs/api.md`](docs/api.md)
- When something goes wrong, and routine jobs: [`docs/RUNBOOK.md`](docs/RUNBOOK.md)
- Product spec: [`prompt.txt`](prompt.txt)
- Engineering rules: [`CLAUDE.md`](CLAUDE.md) and [`.claude/handbook/`](.claude/handbook)

**Status:** all ten phases built; Phase 10 (hardening and launch) in progress. Live on Paystack **test**
keys at <https://cronticket.vercel.app> until launch.

## What it does

- **Buyers:** find events (search, filters, categories, trending), hold tickets for 10 minutes, pay with
  Paystack (or check out free tickets), get QR tickets by email and PDF, transfer them, ask for refunds
  under the event's policy. No account needed to buy.
- **Organizers:** create events with several ticket types, presale codes, promo codes and complimentary
  tickets; review before going live; sales analytics; attendee lists with CSV export; door staff with a
  phone scanner; a wallet with payouts to a Nigerian bank account; an embeddable ticket box for their
  own site.
- **Admins** (`/ocean`): event, image and organizer verification review, refunds, payouts, transactions,
  users, commission and settlement settings, an audit log.

## Stack

Next.js 16 (App Router, Cache Components) · TypeScript · Tailwind CSS v4 + shadcn/ui · Drizzle ORM on
Supabase Postgres · Upstash Redis · Better Auth · Paystack · Cloudinary · Resend · Vercel.

## Setup

Requirements: Node 24, pnpm (`npm install -g pnpm`). Use **pnpm only**; never `npm install`.

```bash
pnpm install
cp .env.example .env.local   # then fill in the values (each one is explained in the file)
pnpm db:migrate              # apply migrations (uses DIRECT_DATABASE_URL)
pnpm db:seed                 # demo categories, organizers, events, a presale tier and a promo code
pnpm dev                     # http://localhost:3000
```

The server refuses to start if a required environment variable is missing or malformed, and lists
which ones. `GET /api/health` reports whether Postgres and Redis are reachable.

- Run the dev server on the port in `NEXT_PUBLIC_APP_URL` (`pnpm dev --port 3002` if it says 3002):
  checkout and email links are built from it.
- `pnpm db:migrate` and `pnpm db:seed` change whatever database `DATABASE_URL` points at. If that is the
  production Supabase project, they change the live site: use a separate project for development, or
  apply additive migrations before deploying the code that needs them.

### Accounts in development

- Without `RESEND_API_KEY`, emails (confirmation, password-reset and newsletter links) are printed to
  the terminal running `pnpm dev`. Click the link from there.
- The seeded demo accounts (`admin@`, `organizer@`, `attendee@cronticket.test`, plus two more organizers)
  have no password.
  Use "Forgot your password?" to set one.
- To make your own account an admin: register it, then `pnpm make-admin you@example.com`.
  Admin and organizer roles are kept on separate accounts.

### Buying tickets in development

- Use Paystack **test** keys (`sk_test_…`); the app refuses a live key outside production. Pay with one of
  Paystack's [test cards](https://paystack.com/docs/payments/test-payments).
- Paystack can't reach `localhost`, so locally the webhook never arrives. That's fine: the page Paystack
  returns you to confirms the payment with Paystack itself. On a deployed site, set the webhook URL in
  Paystack (Settings → API Keys & Webhooks) to `https://<your-domain>/api/webhooks/paystack`.
- Without `QSTASH_TOKEN`, background jobs (releasing a hold when its time is up) are logged and skipped;
  expired holds are still freed by the next reservation.
- Demo codes on **Afrobeats Under the Stars**: promo code `LAGOS10` (10% off) and presale code
  `AFROINSIDER` for the "Insider Presale" tier. **Sunday Praise Concert** has free tickets, which skip Paystack.
- After buying, "View your tickets" opens the order page (QR codes and a PDF download). Its link,
  `/orders/<reference>?key=…`, is also in the confirmation email, which is printed to the terminal
  without `RESEND_API_KEY`.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Development server |
| `pnpm build` / `pnpm start` | Production build and server (the build needs no secrets) |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | Generates route types, then runs `tsc` |
| `pnpm test` | Vitest. Database tests run the real migrations on PGlite, an in-process Postgres, so no Docker or Supabase is needed. The ticket-hold tests need the Upstash Redis in `.env.local` (they use throwaway keys and delete them) and are skipped without it |
| `pnpm db:generate` | Create a migration from schema changes in `src/db/schema/` |
| `pnpm db:migrate` | Apply migrations |
| `pnpm db:seed` | Load demo data (safe to re-run) |
| `pnpm db:studio` | Browse the database |
| `pnpm make-admin <email>` | Promote an existing account to admin |

## Database changes

1. Edit the schema in `src/db/schema/`.
2. `pnpm db:generate`, then review the SQL in `drizzle/`.
3. A new table needs RLS enabled in a migration; `tests/integration/schema.test.ts` fails otherwise.
4. Things Drizzle can't express (triggers, extensions, RLS) go in a custom migration:
   `pnpm drizzle-kit generate --custom --name <what>`.

## Deployment

Vercel, region Dublin (`dub1`, next to Supabase in eu-west-1), Node 24. Pushing to `main` deploys to
production; GitHub Actions runs lint, types, tests and build on each push to `main` and each pull request
(`.github/workflows/ci.yml`).

- **Environment variables** are set in Vercel for **Production only**. Preview deployments fail at
  startup on purpose: giving them the same variables would point them at the live database and
  Paystack account. They need their own Supabase project, Redis and test keys first.
- After changing a variable in Vercel, **redeploy**: it only applies to new deployments.
- **Scheduled jobs:** Vercel Cron (`vercel.json`) calls `/api/cron/*` daily with `CRON_SECRET`; QStash
  calls `/api/jobs/release-reservation` when a ticket hold ends. Both are listed in
  [`docs/api.md`](docs/api.md).
- **Paystack:** set the webhook URL to `https://<domain>/api/webhooks/paystack` and turn transfer OTP off
  (Settings → Preferences), or payouts wait for a code. The app refuses a live key (`sk_live_…`) outside
  production. Switching to the live key is a launch-day step in [`docs/RUNBOOK.md`](docs/RUNBOOK.md).
- **Before launch:** a domain verified in Resend (`EMAIL_FROM`), the Resend key, the Paystack live key,
  and a lawyer's review of `/terms` and `/privacy`.

## Patched dependencies

Two packages carry small patches (`patches/`, applied by pnpm through `pnpm-workspace.yaml`). Re-check
both before upgrading either package:

- **`postgres@3.4.7`:** with `max_pipeline: 0` (needed for Supabase's transaction pooler), upstream
  skipped reserving the connection in `sql.begin`, so every transaction failed with
  `UNSAFE_TRANSACTION`. Without the patch, checkout breaks.
- **`drizzle-orm@0.45.4`:** query errors no longer print their parameter values, which kept session
  tokens out of the logs. `tests/integration/query-errors.test.ts` guards it.
