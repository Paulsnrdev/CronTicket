import { SiteHeader } from "@/components/shared/site-header";

// Form on the paper side; an obsidian panel on wide screens says what an account is for.
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />
      <main className="grid flex-1 lg:grid-cols-2">
        <div className="flex justify-center px-4 py-12 sm:py-20 lg:items-center">
          <div className="w-full max-w-md">{children}</div>
        </div>
        <aside className="dark hidden flex-col justify-between gap-10 p-12 lg:flex xl:p-16" aria-hidden>
          <p className="eyebrow text-primary">Discover. Book. Attend.</p>
          <div className="flex flex-col gap-6">
            <p className="display text-6xl xl:text-7xl">Your tickets, in one place.</p>
            <p className="max-w-md text-lg text-muted-foreground">
              Every ticket you buy lands in your account and your inbox. At the door, open it on your phone and show the
              QR code.
            </p>
          </div>
          <p className="text-sm text-muted-foreground">Concerts · Parties · Conferences · Festivals</p>
        </aside>
      </main>
    </div>
  );
}
