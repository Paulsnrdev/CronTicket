import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";

import { ThemeProvider } from "@/components/shared/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { SITE_URL } from "@/lib/site";

import "./globals.css";

const sans = Geist({ variable: "--font-geist-sans", subsets: ["latin"], display: "swap" });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"], display: "swap" });
// Display face for editorial headlines only; it has a single weight.
const display = Instrument_Serif({
  variable: "--font-instrument-serif",
  weight: "400",
  style: ["normal", "italic"],
  subsets: ["latin"],
  display: "swap",
});

const description =
  "Discover concerts, parties, conferences, festivals and experiences happening around you, and secure your ticket with CronTicket.";

export const metadata: Metadata = {
  // Resolves relative URLs in metadata (canonical links, Open Graph images) to absolute ones.
  metadataBase: new URL(SITE_URL),
  title: { default: "CronTicket — Discover. Book. Attend.", template: "%s · CronTicket" },
  description,
  applicationName: "CronTicket",
  openGraph: { siteName: "CronTicket", locale: "en_NG", type: "website", description },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  // Paper, matching the default light theme.
  themeColor: "#f5f3ee",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en-NG"
      // next-themes sets the theme class before hydration, which React would otherwise flag.
      suppressHydrationWarning
      className={`${sans.variable} ${mono.variable} ${display.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        {/* Light by default: the editorial design places its own dark sections. Visitors can still switch. */}
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
          {children}
          <Toaster richColors closeButton />
        </ThemeProvider>
      </body>
    </html>
  );
}
