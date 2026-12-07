import { SiteHeader } from "@/components/shared/site-header";

// Holding page until the public homepage lands in Phase 3.
export default function HomePage() {
  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-16 sm:px-6">
        <p className="text-sm font-semibold tracking-wide text-primary uppercase">
          Discover. Book. Attend.
        </p>
        <h1 className="mt-4 max-w-3xl text-4xl font-extrabold text-balance sm:text-6xl">
          Find your next experience. Get your ticket.
        </h1>
        <p className="mt-6 max-w-2xl text-lg text-pretty text-muted-foreground">
          Concerts, parties, conferences and festivals happening around you, with tickets you can
          trust. CronTicket is launching soon.
        </p>
      </main>
    </div>
  );
}
