import { SITE_URL } from "@/lib/site";

// RFC 9116: where to report a security problem. Built with each deploy, so Expires (required,
// at most a year ahead) moves forward on its own as long as the site is deployed now and then.
export function GET() {
  const expires = new Date(Date.now() + 365 * 24 * 60 * 60_000).toISOString();
  const body = [
    `Contact: ${new URL("/contact", SITE_URL)}`,
    `Expires: ${expires}`,
    "Preferred-Languages: en",
    `Canonical: ${new URL("/.well-known/security.txt", SITE_URL)}`,
    "",
  ].join("\n");
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
