// Demo data for local development and previews. Safe to run repeatedly:
// every row is keyed on a fixed slug/email/key and skipped if it already exists.
import { eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import * as schema from "./schema";

const { categories, events, organizerProfiles, platformSettings, ticketTiers, users } = schema;

type SeedDb = PgDatabase<PgQueryResultHKT, typeof schema>;

export const CATEGORIES = [
  ["concerts-music", "Concerts and Music"],
  ["nightlife-parties", "Nightlife and Parties"],
  ["technology-conferences", "Technology and Conferences"],
  ["sports", "Sports"],
  ["arts-culture", "Arts and Culture"],
  ["workshops-training", "Workshops and Training"],
  ["business-networking", "Business and Networking"],
  ["festivals", "Festivals"],
  ["religious-events", "Religious Events"],
  ["education", "Education"],
  ["comedy-entertainment", "Comedy and Entertainment"],
  ["other-events", "Other Events"],
] as const;

type CategorySlug = (typeof CATEGORIES)[number][0];

const naira = (amount: number) => amount * 100;
const DAY = 24 * 60 * 60 * 1000;

type TierSeed = {
  name: string;
  description: string;
  price: number;
  quantity: number;
  ticketsPerUnit?: number;
  maxPerOrder?: number;
};

type EventSeed = {
  slug: string;
  category: CategorySlug;
  title: string;
  summary: string;
  description: string;
  daysFromNow: number;
  startHour: number;
  durationHours: number;
  venue?: { name: string; address: string; city: string; state: string };
  isFeatured?: boolean;
  tiers: TierSeed[];
};

const EVENTS: EventSeed[] = [
  {
    slug: "afrobeats-under-the-stars-lagos",
    category: "concerts-music",
    title: "Afrobeats Under the Stars",
    summary: "An open-air night of live Afrobeats with a full band on the Lagos waterfront.",
    description:
      "Five acts, one stage and the Atlantic breeze. Gates open at 6pm, music runs till late. Food vendors and a cash-free bar on site.",
    daysFromNow: 21,
    startHour: 18,
    durationHours: 6,
    venue: {
      name: "Eko Atlantic Waterfront",
      address: "Ocean Parade, Eko Atlantic City",
      city: "Lagos",
      state: "Lagos",
    },
    isFeatured: true,
    tiers: [
      { name: "Early Bird", description: "Limited first release.", price: 10_000, quantity: 300 },
      { name: "Regular", description: "General admission.", price: 15_000, quantity: 1_500 },
      { name: "VIP", description: "Raised viewing deck and fast-track entry.", price: 50_000, quantity: 200 },
      {
        name: "Table for 10",
        description: "Reserved table by the stage with bottle service. Issues 10 tickets.",
        price: 1_000_000,
        quantity: 20,
        ticketsPerUnit: 10,
        maxPerOrder: 2,
      },
    ],
  },
  {
    slug: "abuja-tech-summit",
    category: "technology-conferences",
    title: "Abuja Tech Summit",
    summary: "Two tracks on fintech, AI and public-sector technology, with founders and builders from across Nigeria.",
    description:
      "Keynotes, panels and hands-on workshops. Lunch and refreshments included. Bring your laptop for the afternoon labs.",
    daysFromNow: 35,
    startHour: 9,
    durationHours: 9,
    venue: {
      name: "International Conference Centre",
      address: "Herbert Macaulay Way, Central Business District",
      city: "Abuja",
      state: "FCT",
    },
    isFeatured: true,
    tiers: [
      { name: "Student", description: "Valid student ID required at the door.", price: 5_000, quantity: 200 },
      { name: "Regular", description: "Full-day access to both tracks.", price: 25_000, quantity: 800 },
      { name: "VIP", description: "Reserved seating and speaker dinner.", price: 100_000, quantity: 60 },
    ],
  },
  {
    slug: "laugh-out-loud-ibadan",
    category: "comedy-entertainment",
    title: "Laugh Out Loud Ibadan",
    summary: "A night of stand-up from six of the country's sharpest comedians.",
    description: "Doors open at 6:30pm. Show starts 7:30pm prompt. 18+ only.",
    daysFromNow: 14,
    startHour: 19,
    durationHours: 3,
    venue: {
      name: "Civic Centre",
      address: "Idi-Ape, Ibadan",
      city: "Ibadan",
      state: "Oyo",
    },
    tiers: [
      { name: "Regular", description: "Open seating.", price: 7_500, quantity: 600 },
      { name: "VIP", description: "Front three rows.", price: 20_000, quantity: 80 },
    ],
  },
  {
    slug: "garden-city-food-festival",
    category: "festivals",
    title: "Garden City Food Festival",
    summary: "Fifty food vendors, live cooking stages and a children's play area.",
    description: "A family day out celebrating the food of the South-South. Free entry for children under 5.",
    daysFromNow: 42,
    startHour: 11,
    durationHours: 8,
    venue: {
      name: "Port Harcourt Pleasure Park",
      address: "Aba Road, Rumuola",
      city: "Port Harcourt",
      state: "Rivers",
    },
    tiers: [
      { name: "Day Pass", description: "Entry for one adult.", price: 3_000, quantity: 5_000 },
      {
        name: "Family of 4",
        description: "Entry for two adults and two children. Issues 4 tickets.",
        price: 10_000,
        quantity: 400,
        ticketsPerUnit: 4,
        maxPerOrder: 2,
      },
    ],
  },
  {
    slug: "coal-city-founders-meetup",
    category: "business-networking",
    title: "Coal City Founders Meetup",
    summary: "An evening for founders, operators and investors in the South-East.",
    description: "Short talks, then open networking. Light refreshments provided.",
    daysFromNow: 10,
    startHour: 17,
    durationHours: 3,
    venue: {
      name: "Nike Lake Resort",
      address: "Nike Lake Road, Abakpa Nike",
      city: "Enugu",
      state: "Enugu",
    },
    tiers: [{ name: "Free Entry", description: "Registration required.", price: 0, quantity: 250 }],
  },
  {
    slug: "product-design-masterclass-online",
    category: "workshops-training",
    title: "Product Design Masterclass",
    summary: "A live, hands-on online workshop on designing products for African markets.",
    description: "Three hours, live on video. The joining link is sent to ticket holders before the start.",
    daysFromNow: 7,
    startHour: 10,
    durationHours: 3,
    tiers: [{ name: "Attendee", description: "Live session and recording.", price: 15_000, quantity: 500 }],
  },
];

async function upsertUser(db: SeedDb, values: typeof users.$inferInsert) {
  await db.insert(users).values(values).onConflictDoNothing({ target: users.email });
  const [user] = await db.select().from(users).where(eq(users.email, values.email));
  return user;
}

export async function seed(db: SeedDb, now = new Date()) {
  await db
    .insert(categories)
    .values(CATEGORIES.map(([slug, name], i) => ({ slug, name, sortOrder: i })))
    .onConflictDoNothing({ target: categories.slug });
  const categoryRows = await db.select().from(categories);
  const categoryId = new Map(categoryRows.map((c) => [c.slug, c.id]));

  await db
    .insert(platformSettings)
    .values([
      { key: "commission_rate_bps", value: 500 },
      { key: "settlement_days", value: 1 },
      { key: "supported_currencies", value: ["NGN"] },
    ])
    .onConflictDoNothing({ target: platformSettings.key });

  // Demo accounts have no password until auth lands in Phase 2.
  await upsertUser(db, { name: "CronTicket Admin", email: "admin@cronticket.test", role: "admin", emailVerified: true });
  await upsertUser(db, { name: "Chiamaka Eze", email: "attendee@cronticket.test", emailVerified: true });
  const organizerUser = await upsertUser(db, {
    name: "Tobi Adeyemi",
    email: "organizer@cronticket.test",
    role: "organizer",
    emailVerified: true,
    phone: "+2348031234567",
  });

  await db
    .insert(organizerProfiles)
    .values({
      userId: organizerUser.id,
      slug: "naija-nights-live",
      displayName: "Naija Nights Live",
      businessName: "Naija Nights Entertainment Ltd",
      email: organizerUser.email,
      phone: "+2348031234567",
      description: "Concerts, comedy and festivals across Nigeria since 2016.",
      verificationStatus: "verified",
      verifiedAt: now,
    })
    .onConflictDoNothing({ target: organizerProfiles.slug });
  const [organizer] = await db
    .select()
    .from(organizerProfiles)
    .where(eq(organizerProfiles.slug, "naija-nights-live"));

  for (const seedEvent of EVENTS) {
    const eventCategoryId = categoryId.get(seedEvent.category);
    if (!eventCategoryId) throw new Error(`Category ${seedEvent.category} is missing`);

    const startsAt = new Date(now.getTime() + seedEvent.daysFromNow * DAY);
    startsAt.setUTCHours(seedEvent.startHour - 1, 0, 0, 0); // Lagos is UTC+1
    const endsAt = new Date(startsAt.getTime() + seedEvent.durationHours * 60 * 60 * 1000);

    const [created] = await db
      .insert(events)
      .values({
        organizerId: organizer.id,
        categoryId: eventCategoryId,
        slug: seedEvent.slug,
        title: seedEvent.title,
        summary: seedEvent.summary,
        description: seedEvent.description,
        status: "published",
        publishedAt: now,
        startsAt,
        endsAt,
        format: seedEvent.venue ? "physical" : "online",
        venueName: seedEvent.venue?.name,
        address: seedEvent.venue?.address,
        city: seedEvent.venue?.city,
        state: seedEvent.venue?.state,
        isFeatured: seedEvent.isFeatured ?? false,
      })
      .onConflictDoNothing({ target: events.slug })
      .returning({ id: events.id });

    // Tiers are only added with a newly created event, so re-running never duplicates them.
    if (!created) continue;
    await db.insert(ticketTiers).values(
      seedEvent.tiers.map((tier, i) => ({
        eventId: created.id,
        name: tier.name,
        description: tier.description,
        priceMinor: naira(tier.price),
        quantity: tier.quantity,
        ticketsPerUnit: tier.ticketsPerUnit ?? 1,
        maxPerOrder: tier.maxPerOrder ?? 10,
        sortOrder: i,
      })),
    );
  }
}
