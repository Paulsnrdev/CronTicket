// Reads a map pin out of a Google Maps link, so organizers can paste one instead of typing
// coordinates. Short links (maps.app.goo.gl) hide the coordinates behind a redirect, so they're
// not accepted; the form asks for the link from the address bar instead.
const PATTERNS = [
  /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/, // the pin itself, in place links
  /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/, // the map's centre
  /[?&](?:q|query|ll|destination)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i,
];

export function parseMapLink(link: string): { latitude: number; longitude: number } | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  if (!/(^|\.)google\.[a-z.]+$/.test(url.hostname) && url.hostname !== "goo.gl") return null;

  for (const pattern of PATTERNS) {
    const match = link.match(pattern);
    if (!match) continue;
    const latitude = Number(match[1]);
    const longitude = Number(match[2]);
    if (Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) return { latitude, longitude };
  }
  return null;
}
