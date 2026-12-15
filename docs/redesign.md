# CronTicket — Redesign (audit, design system, progress)

Started 2026-12-15. Presentation only: no schema, server action, API, payment, auth or tenancy logic changes.
Pick up from the first unchecked item in **Progress**.

## 1. Audit summary

**Architecture.** Next.js 16 App Router with Cache Components, Tailwind v4, shadcn/ui primitives (button, input,
card, field, alert, label, native-select, textarea, skeleton, sonner), lucide icons, next-themes (light/dark,
default "system"), Drizzle, Better Auth, Paystack. Feature folders in `src/features/*`, pages in `src/app/*`.
Pages stream data behind `<Suspense>`; forms are server actions or plain GET forms that work before hydration.

**Routes by area.**

| Area | Routes |
|---|---|
| Public marketplace | `/`, `/events`, `/events/[slug]`, `/organizers/[slug]`, `/about`, `/help`, `/contact`, `/terms`, `/privacy`, `/refund-policy`, `/newsletter`, `/transfers/[token]`, `/scanner-invites/[token]` |
| Booking | `/checkout/[reservationId]`, `/checkout/result`, `/orders/[reference]`, `/embed/[eventSlug]`(+checkout) |
| Auth | `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`, `/verified` |
| Attendee | `/account`, `/account/tickets`, `/account/tickets/[ticketId]`, `/account/orders`, `/account/notifications`, `/account/settings` |
| Organizer | `/organizer`, `/organizer/onboarding`, `/organizer/events`(+new, [id], edit, preview, tickets, promo-codes, attendees, complimentary, analytics, scanners, embed), `/organizer/wallet`(+accounts), `/organizer/profile` |
| Admin | `/ocean`(+login), users, verifications, events(+preview), images, transactions, payouts, refunds, settings, audit |
| Scanner | `/scan`, `/scan/[eventId]` |

**Main problems.**

1. *No visual identity.* Tokens are Tailwind's slate + blue-600; Bricolage headings; every surface is the same
   `rounded-xl bg-card ring-1` box (25 copies). Reads as a default shadcn template.
2. *Thin navigation.* The header has one link ("Explore events"), hidden on phones, so mobile has no navigation
   at all. No categories, city or search in the header; no account menu.
3. *Monotone homepage.* Eight sections, all "heading + 4-card grid". Categories are icon tiles.
4. *Event cards* put the date in blue caps above the title and the organizer below; placeholder art is a
   blue-cyan gradient. Every list uses the same card.
5. *Event page* is a banner and a long column; key facts are an icon list; five outlined share buttons compete
   with the purchase.
6. *Dashboards look like the public site.* Attendee, organizer and admin areas are the public header plus a
   tab strip; admin has ten tabs in a horizontal scroller.
7. *Scanner:* "Already used", "Wrong event" and "Invalid" share the same red, so a duplicate scan isn't
   distinguishable at a glance. No scan history.
8. *Touch targets:* default button and input height is 32px; pages override it ad hoc (`h-10`, `h-11`).
9. *Mobile filters* sit in a `<details>` box above the results.

What already works and is kept: streaming + skeletons, GET-form filters in the URL, accessible labels and
live regions, the ticket stepper rules, hold timer, server-confirmed payment states, black-on-white QR.

## 2. Design system

**Direction:** modern editorial. Warm paper surfaces, ink type, one electric cobalt accent, and deliberate
obsidian "dark islands" (homepage spotlight, event hero, organizer pitch, footer, scanner).

**Colour** (`src/app/globals.css`; contrast measured, WCAG AA):

| Token | Light | Dark | Use |
|---|---|---|---|
| background | `#f5f3ee` paper | `#0d0d0f` obsidian | page |
| card | `#ffffff` | `#18181b` | raised content |
| foreground | `#16140f` ink (16.6:1) | `#f3f1ec` (17.2:1) | text |
| muted-foreground | `#67635b` (5.4:1) | `#a29e96` (7.3:1) | secondary text |
| primary | `#2b45e8` cobalt, white text 6.7:1 | `#7086ff`, obsidian text 6.1:1 | actions, links, selection |
| highlight | `#22c3dc` ice cyan, ink text | same | Presale / Featured only |
| vip | `#e8b33a` gold, ink text | same | VIP / Table only |
| warning | `#f0a31a` amber, ink text | same | already used, wrong event, holds ending |
| success | `#15803d`, white text 5.0:1 | `#4ade80` text | admitted, paid |
| destructive | `#b42318`, white text 6.6:1 | `#f87167` text | invalid, failed, delete |

Dark islands: add the `dark` class to a section; the tokens re-resolve inside it, so components need no
special variants. The site defaults to light; the theme switch remains (footer, account menu).

**Type.** Instrument Serif (display: page heroes, editorial section titles, event titles) + Geist (UI and body)
+ Geist Mono (codes, timers, tabular figures). Utilities: `font-display`, `eyebrow`. Dashboards use Geist only.

**Shape and depth.** Radius base 0.5rem (buttons/inputs 6px, panels 10px, images 4px). Hairline borders instead
of rings; shadows only on overlays (menus, sheets, sticky purchase bar).

**Layout.** `page-container` (max 80rem, 16/24/32px gutters). Public grid 12 columns; dashboards: sidebar
15rem + fluid content.

**Motion.** 150ms (hover/press) and 250ms (sheets, menus), `ease-out`. Image zoom on card hover only. All
motion off under `prefers-reduced-motion`.

**Components.** ui: Button (40px default, 48px lg, `ink` variant), Input, Textarea, NativeSelect, Card,
Alert (`success`, `warning`), Sheet, DropdownMenu. shared: SiteHeader, MobileNav, header menus (Categories,
Cities, AccountMenu), SiteFooter, PageHeader, EmptyState, StatusBadge, DashboardShell, SectionNav,
`useConfirm` (replaces `window.confirm`). discovery: EventCard, EventRow, EventFeature, EventRail,
FiltersSheet. orders: TicketStub, OrderStatusBadge.

## 3. Progress

- [x] Phase 2 — tokens, fonts, primitives, header/footer/mobile nav
- [x] Phase 3 — home, explore, event page, organizer page, auth, info pages
- [x] Phase 4 — ticket picker, checkout, result, order/ticket pages
- [x] Phase 5 — account shell and pages
- [x] Phase 6 — organizer shell and pages, event form steps
- [x] Phase 7 — admin shell and pages
- [x] Phase 8 — scanner
- [x] Phase 9 — typecheck, lint, tests (383), build; screenshots of public pages at 390 / 768 / 1440
- [ ] Visual check of signed-in areas (account, organizer, admin, scanner with a camera): needs test logins

## 4. Risks

- Shared primitives change size (button 32→40px): pages that set explicit heights keep them; dense admin
  tables use `size="sm"`.
- Theme default moves from "system" to "light" — dark-OS visitors now see the light site unless they switch.
- `next dev` pages don't hydrate on this machine (see memory); interactive checks need `next build && next start`.
- Local `.env.local` points at the production database: browse read-only, no test purchases from dev.
