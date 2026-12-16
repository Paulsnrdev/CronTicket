import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Geist, Geist_Mono } from "next/font/google";

import { RevealObserver } from "@/components/shared/reveal-observer";
import { ThemeProvider } from "@/components/shared/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { SITE_URL } from "@/lib/site";

import "./globals.css";

const sans = Geist({ variable: "--font-geist-sans", subsets: ["latin"], display: "swap" });
const mono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"], display: "swap" });
const heading = Bricolage_Grotesque({
  variable: "--font-bricolage",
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
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f0f0f0" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en-NG"
      // next-themes sets the theme class before hydration, which React would otherwise flag.
      suppressHydrationWarning
      className={`${sans.variable} ${mono.variable} ${heading.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          {children}
          <Toaster richColors closeButton />
          <RevealObserver />
        </ThemeProvider>
      </body>
    </html>
  );
}
