// Demo data for local development and previews. Safe to run repeatedly:
// every row is keyed on a fixed slug/email/key and skipped if it already exists.
import { eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

import { DEFAULT_PAYSTACK_FEE } from "@/features/checkout/pricing";
import { hashPresaleCode } from "@/features/reservations/presale";

import * as schema from "./schema";

const { categories, events, organizerProfiles, platformSettings, promoCodes, ticketTiers, users } = schema;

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
  // Units already sold, to show "Selling fast" and "Sold out" before checkout exists.
  sold?: number;
  // Sales open this many days from now ("Coming soon").
  salesOpenInDays?: number;
  // Makes it a presale tier, unlocked with this code.
  presaleCode?: string;
};

type OrganizerSlug = (typeof ORGANIZERS)[number]["slug"];

type EventSeed = {
  slug: string;
  organizer?: OrganizerSlug;
  status?: "published" | "cancelled";
  category: CategorySlug;
  title: string;
  summary: string;
  description: string;
  daysFromNow: number;
  startHour: number;
  durationHours: number;
  venue?: { name: string; address: string; city: string; state: string };
  isFeatured?: boolean;
  feeBearer?: "buyer" | "organizer";
  refundPolicy?: "no_refunds" | "until_7_days";
  minAge?: number;
  tiers: TierSeed[];
};

const ORGANIZERS = [
  {
    slug: "naija-nights-live",
    email: "organizer@cronticket.test",
    userName: "Tobi Adeyemi",
    displayName: "Naija Nights Live",
    businessName: "Naija Nights Entertainment Ltd",
    phone: "+2348031234567",
    description: "Concerts, comedy and festivals across Nigeria since 2016.",
    verified: true,
  },
  {
    slug: "lagos-tech-collective",
    email: "techcollective@cronticket.test",
    userName: "Funmi Okafor",
    displayName: "Lagos Tech Collective",
    businessName: "Lagos Tech Collective",
    phone: "+2348091234567",
    description: "Meetups, pitch nights and hands-on training for builders across Nigeria.",
    verified: true,
  },
  {
    slug: "abuja-arts-house",
    email: "artshouse@cronticket.test",
    userName: "Musa Bello",
    displayName: "Abuja Arts House",
    businessName: null,
    phone: "+2348071234567",
    description: "Exhibitions, book fairs and cultural days in the North.",
    verified: false,
  },
] as const;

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
    refundPolicy: "until_7_days",
    tiers: [
      {
        name: "Insider Presale",
        description: "For mailing-list members. Code: AFROINSIDER",
        price: 8_000,
        quantity: 100,
        maxPerOrder: 4,
        presaleCode: "AFROINSIDER",
      },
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
  {
    slug: "lagos-startup-pitch-night",
    organizer: "lagos-tech-collective",
    category: "technology-conferences",
    title: "Lagos Startup Pitch Night",
    summary: "Ten early-stage startups pitch to a panel of angel investors. Open to everyone.",
    description: "Each team gets five minutes and five questions. Networking afterwards. Registration required.",
    daysFromNow: 5,
    startHour: 18,
    durationHours: 3,
    venue: { name: "The Zone Tech Park", address: "Plot 9 Gbagada Industrial Scheme", city: "Lagos", state: "Lagos" },
    tiers: [{ name: "Free Entry", description: "Registration required.", price: 0, quantity: 300, sold: 120 }],
  },
  {
    slug: "detty-december-beach-party",
    category: "nightlife-parties",
    title: "Detty December Beach Party",
    summary: "Sunset to sunrise on the beach with four DJs, fire dancers and a silent disco.",
    description: "Gates open at 4pm. Over-18s only; bring ID. No re-entry after midnight.",
    daysFromNow: 18,
    startHour: 16,
    durationHours: 12,
    venue: { name: "Atlantic Beach Club", address: "Oniru, Victoria Island", city: "Lagos", state: "Lagos" },
    isFeatured: true,
    feeBearer: "organizer",
    minAge: 18,
    tiers: [
      { name: "Early Bird", description: "First release.", price: 5_000, quantity: 200, sold: 200 },
      { name: "Regular", description: "General admission.", price: 10_000, quantity: 1_000, sold: 850 },
      { name: "VIP", description: "Cabana access and a welcome drink.", price: 40_000, quantity: 100, sold: 60 },
    ],
  },
  {
    slug: "lagos-jazz-brunch",
    category: "concerts-music",
    title: "Lagos Jazz Brunch",
    summary: "A slow Sunday of live jazz, highlife standards and a three-course brunch.",
    description: "Seating is by table; arrive by noon. Brunch is included with every ticket.",
    daysFromNow: 12,
    startHour: 12,
    durationHours: 4,
    venue: { name: "Terra Kulture", address: "1376 Tiamiyu Savage Street, Victoria Island", city: "Lagos", state: "Lagos" },
    tiers: [{ name: "Brunch Seat", description: "Brunch and the full show.", price: 25_000, quantity: 120 }],
  },
  {
    slug: "abuja-contemporary-art-exhibition",
    organizer: "abuja-arts-house",
    category: "arts-culture",
    title: "Contemporary Art Exhibition",
    summary: "New painting, sculpture and photography from twenty Northern Nigerian artists.",
    description: "Open daily for a week. Guided tours at 11am and 3pm.",
    daysFromNow: 18,
    startHour: 10,
    durationHours: 8,
    venue: { name: "National Gallery of Art", address: "Garki Area 11", city: "Abuja", state: "FCT" },
    tiers: [{ name: "Entry", description: "Free entry, any day.", price: 0, quantity: 2_000 }],
  },
  {
    slug: "northern-heritage-fair-kano",
    organizer: "abuja-arts-house",
    category: "festivals",
    title: "Northern Heritage Fair",
    summary: "Craft markets, horsemanship displays, music and food from across the North.",
    description: "A full day celebrating Northern culture. Family friendly; children under 12 enter free.",
    daysFromNow: 25,
    startHour: 10,
    durationHours: 9,
    venue: { name: "Sani Abacha Stadium Grounds", address: "Kofar Mata", city: "Kano", state: "Kano" },
    tiers: [
      { name: "Day Pass", description: "Entry for one adult.", price: 2_000, quantity: 4_000 },
      { name: "Grandstand", description: "Covered seating for the displays.", price: 8_000, quantity: 300 },
    ],
  },
  {
    slug: "sunday-praise-concert-ibadan",
    category: "religious-events",
    title: "Sunday Praise Concert",
    summary: "An evening of gospel music with three choirs and a live band.",
    description: "Doors open at 4pm. Free entry; seats are first come, first served.",
    daysFromNow: 16,
    startHour: 16,
    durationHours: 4,
    venue: { name: "Trans Amusement Park Arena", address: "Bodija", city: "Ibadan", state: "Oyo" },
    tiers: [{ name: "Free Seat", description: "Registration required.", price: 0, quantity: 1_500 }],
  },
  {
    slug: "data-science-bootcamp-online",
    organizer: "lagos-tech-collective",
    category: "education",
    title: "Data Science Bootcamp",
    summary: "Four live evenings of Python, SQL and dashboards, taught with Nigerian datasets.",
    description: "Live online, 6pm to 9pm, Monday to Thursday. Recordings and exercises included.",
    daysFromNow: 20,
    startHour: 18,
    durationHours: 75,
    tiers: [
      { name: "Standard", description: "Live sessions and recordings.", price: 30_000, quantity: 200 },
      { name: "Mentored", description: "Adds weekly one-to-one reviews.", price: 75_000, quantity: 30 },
    ],
  },
  {
    slug: "five-a-side-football-cup-lagos",
    category: "sports",
    title: "Five-a-Side Football Cup",
    summary: "Sixteen amateur teams, one trophy. Spectator tickets include the final.",
    description: "Group stage in the morning, knockouts in the afternoon. Teams register separately.",
    daysFromNow: 9,
    startHour: 9,
    durationHours: 9,
    venue: { name: "Onikan Mini Stadium", address: "King George V Road, Onikan", city: "Lagos", state: "Lagos" },
    tiers: [{ name: "Spectator", description: "All matches, all day.", price: 1_500, quantity: 800, sold: 300 }],
  },
  {
    slug: "abuja-comedy-night",
    category: "comedy-entertainment",
    title: "Abuja Comedy Night",
    summary: "A sold-out night of stand-up with four headliners.",
    description: "Doors 6:30pm, show 7:30pm. 18+ only.",
    daysFromNow: 6,
    startHour: 19,
    durationHours: 3,
    venue: { name: "Transcorp Hilton Ballroom", address: "1 Aguiyi Ironsi Street, Maitama", city: "Abuja", state: "FCT" },
    tiers: [
      { name: "Regular", description: "Open seating.", price: 15_000, quantity: 400, sold: 400 },
      { name: "VIP", description: "Front tables.", price: 40_000, quantity: 60, sold: 60 },
    ],
  },
  {
    slug: "owambe-fest-lagos",
    category: "nightlife-parties",
    title: "Owambe Fest",
    summary: "The biggest party of the season: live bands, aso-ebi parade and small chops all night.",
    description: "Dress to impress. Tickets go on sale soon.",
    daysFromNow: 40,
    startHour: 15,
    durationHours: 9,
    venue: { name: "Eko Hotel Convention Centre", address: "Adetokunbo Ademola Street, Victoria Island", city: "Lagos", state: "Lagos" },
    tiers: [
      { name: "Regular", description: "General admission.", price: 20_000, quantity: 3_000, salesOpenInDays: 10 },
      { name: "Table for 10", description: "Reserved table. Issues 10 tickets.", price: 500_000, quantity: 50, ticketsPerUnit: 10, maxPerOrder: 2, salesOpenInDays: 10 },
    ],
  },
  {
    slug: "lagos-book-fair",
    organizer: "abuja-arts-house",
    category: "arts-culture",
    title: "Lagos Book Fair",
    summary: "Publishers, signings and readings from Nigerian authors.",
    description: "Two days of books, talks and workshops for readers and writers.",
    daysFromNow: -20,
    startHour: 10,
    durationHours: 8,
    venue: { name: "Freedom Park", address: "1 Hospital Road, Lagos Island", city: "Lagos", state: "Lagos" },
    tiers: [{ name: "Entry", description: "Free entry.", price: 0, quantity: 1_000, sold: 640 }],
  },
  {
    slug: "benin-gospel-night",
    status: "cancelled",
    category: "religious-events",
    title: "Benin Gospel Night",
    summary: "A night of worship with choirs from across Edo State.",
    description: "This event has been cancelled. Ticket holders will be refunded.",
    daysFromNow: 15,
    startHour: 18,
    durationHours: 4,
    venue: { name: "Samuel Ogbemudia Stadium", address: "Ring Road", city: "Benin City", state: "Edo" },
    tiers: [{ name: "Regular", description: "General admission.", price: 3_000, quantity: 2_000 }],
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
      { key: "commission_rate_bps", value: 450 },
      { key: "commission_flat_minor", value: 10_000 },
      { key: "settlement_days", value: 1 },
      { key: "supported_currencies", value: ["NGN"] },
      { key: "paystack_fee", value: DEFAULT_PAYSTACK_FEE },
    ])
    .onConflictDoNothing({ target: platformSettings.key });

  // Demo accounts have no password; sign in with your own registered account.
  await upsertUser(db, { name: "CronTicket Admin", email: "admin@cronticket.test", role: "admin", emailVerified: true });
  await upsertUser(db, { name: "Chiamaka Eze", email: "attendee@cronticket.test", emailVerified: true });

  const organizerId = new Map<string, string>();
  for (const seedOrganizer of ORGANIZERS) {
    const user = await upsertUser(db, {
      name: seedOrganizer.userName,
      email: seedOrganizer.email,
      role: "organizer",
      emailVerified: true,
      phone: seedOrganizer.phone,
    });
    await db
      .insert(organizerProfiles)
      .values({
        userId: user.id,
        slug: seedOrganizer.slug,
        displayName: seedOrganizer.displayName,
        businessName: seedOrganizer.businessName,
        email: user.email,
        phone: seedOrganizer.phone,
        description: seedOrganizer.description,
        verificationStatus: seedOrganizer.verified ? "verified" : "unverified",
        verifiedAt: seedOrganizer.verified ? now : null,
      })
      .onConflictDoNothing({ target: organizerProfiles.slug });
    const [profile] = await db
      .select({ id: organizerProfiles.id })
      .from(organizerProfiles)
      .where(eq(organizerProfiles.slug, seedOrganizer.slug));
    organizerId.set(seedOrganizer.slug, profile.id);
  }

  for (const seedEvent of EVENTS) {
    const eventCategoryId = categoryId.get(seedEvent.category);
    if (!eventCategoryId) throw new Error(`Category ${seedEvent.category} is missing`);
    const eventOrganizerId = organizerId.get(seedEvent.organizer ?? "naija-nights-live");
    if (!eventOrganizerId) throw new Error(`Organizer ${seedEvent.organizer} is missing`);

    const startsAt = new Date(now.getTime() + seedEvent.daysFromNow * DAY);
    startsAt.setUTCHours(seedEvent.startHour - 1, 0, 0, 0); // Lagos is UTC+1
    const endsAt = new Date(startsAt.getTime() + seedEvent.durationHours * 60 * 60 * 1000);

    const [created] = await db
      .insert(events)
      .values({
        organizerId: eventOrganizerId,
        categoryId: eventCategoryId,
        slug: seedEvent.slug,
        title: seedEvent.title,
        summary: seedEvent.summary,
        description: seedEvent.description,
        status: seedEvent.status ?? "published",
        publishedAt: now,
        startsAt,
        endsAt,
        format: seedEvent.venue ? "physical" : "online",
        venueName: seedEvent.venue?.name,
        address: seedEvent.venue?.address,
        city: seedEvent.venue?.city,
        state: seedEvent.venue?.state,
        isFeatured: seedEvent.isFeatured ?? false,
        feeBearer: seedEvent.feeBearer,
        refundPolicy: seedEvent.refundPolicy,
        minAge: seedEvent.minAge,
      })
      .onConflictDoNothing({ target: events.slug })
      .returning({ id: events.id });

    // Tiers are only added with a newly created event, so re-running never duplicates them.
    if (!created) continue;
    await db.insert(ticketTiers).values(
      await Promise.all(seedEvent.tiers.map(async (tier, i) => ({
        eventId: created.id,
        name: tier.name,
        description: tier.description,
        priceMinor: naira(tier.price),
        quantity: tier.quantity,
        ticketsPerUnit: tier.ticketsPerUnit ?? 1,
        maxPerOrder: tier.maxPerOrder ?? 10,
        soldCount: tier.sold ?? 0,
        salesStartAt: tier.salesOpenInDays ? new Date(now.getTime() + tier.salesOpenInDays * DAY) : null,
        visibility: tier.presaleCode ? ("presale" as const) : ("public" as const),
        presalePasswordHash: tier.presaleCode ? await hashPresaleCode(tier.presaleCode) : null,
        sortOrder: i,
      }))),
    );
  }

  // A demo promo code: 10% off any ticket for Afrobeats Under the Stars, 100 uses.
  const [afrobeats] = await db.select({ id: events.id }).from(events).where(eq(events.slug, "afrobeats-under-the-stars-lagos"));
  if (afrobeats) {
    await db
      .insert(promoCodes)
      .values({ eventId: afrobeats.id, code: "LAGOS10", type: "percent", value: 10, maxUses: 100 })
      .onConflictDoNothing({ target: [promoCodes.eventId, promoCodes.code] });
  }
}
