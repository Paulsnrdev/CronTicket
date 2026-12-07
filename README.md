# CronTicket

Event discovery and ticketing for Nigeria and West Africa. **Discover. Book. Attend.**

- Architecture, data model and every settled decision: [`docs/architecture.md`](docs/architecture.md)
- Product spec: [`prompt.txt`](prompt.txt)
- Engineering rules: [`CLAUDE.md`](CLAUDE.md) and [`.claude/handbook/`](.claude/handbook)

**Status:** Phase 3 (public site and event discovery) of 10 complete.

## Stack

Next.js 16 (App Router, Cache Components) · TypeScript · Tailwind CSS v4 + shadcn/ui · Drizzle ORM on
Supabase Postgres · Upstash Redis · Better Auth · Paystack · Cloudinary · Resend · Vercel.

## Setup

Requirements: Node 24, pnpm (`npm install -g pnpm`). Use **pnpm only**; never `npm install`.

```bash
pnpm install
cp .env.example .env.local   # then fill in the values
pnpm db:migrate              # apply migrations (uses DIRECT_DATABASE_URL)
pnpm db:seed                 # demo categories, organizers and events
pnpm dev                     # http://localhost:3000
```

The server refuses to start if a required environment variable is missing or malformed, and lists
which ones. `GET /api/health` reports whether Postgres and Redis are reachable.

### Accounts in development

- Without `RESEND_API_KEY`, emails (confirmation, password-reset and newsletter links) are printed to
  the terminal running `pnpm dev`. Click the link from there.
- The seeded demo accounts (`admin@`, `organizer@`, `attendee@cronticket.test`, plus two more organizers)
  have no password.
  Use "Forgot your password?" to set one.
- To make your own account an admin: register it, then `pnpm make-admin you@example.com`.
  Admin and organizer roles are kept on separate accounts.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Development server |
| `pnpm build` / `pnpm start` | Production build and server (the build needs no secrets) |
| `pnpm lint` | ESLint |
| `pnpm typecheck` | Generates route types, then runs `tsc` |
| `pnpm test` | Vitest. Database tests run the real migrations on PGlite, an in-process Postgres, so no Docker or Supabase is needed |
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
