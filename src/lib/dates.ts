// Event times are shown in the event's own timezone (Africa/Lagos by default), never the
// server's or the visitor's, so a 7pm show reads "7:00 PM" wherever the page is rendered.

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string, options: Intl.DateTimeFormatOptions) {
  const key = `${timeZone}:${JSON.stringify(options)}`;
  let format = formatters.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat("en-NG", { timeZone, ...options });
    formatters.set(key, format);
  }
  return format;
}

// "Sat, 14 Mar"
export const formatShortDate = (date: Date, timeZone: string) =>
  formatter(timeZone, { weekday: "short", day: "numeric", month: "short" }).format(date);

// "Saturday, 14 March 2027"
export const formatLongDate = (date: Date, timeZone: string) =>
  formatter(timeZone, { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(date);

// "14 Mar 2027"
export const formatDate = (date: Date, timeZone: string) =>
  formatter(timeZone, { day: "numeric", month: "short", year: "numeric" }).format(date);

// "Mar" and "14", for a calendar-leaf date.
export const formatMonth = (date: Date, timeZone: string) => formatter(timeZone, { month: "short" }).format(date);
export const formatDay = (date: Date, timeZone: string) => formatter(timeZone, { day: "numeric" }).format(date);

// "7:00 pm"
export const formatTime = (date: Date, timeZone: string) =>
  formatter(timeZone, { hour: "numeric", minute: "2-digit" }).format(date);

// Same calendar day in the event's timezone → "Sat, 14 Mar · 7:00 pm – 11:00 pm";
// otherwise both dates are shown.
export function formatEventRange(startsAt: Date, endsAt: Date, timeZone: string): string {
  const startDay = formatShortDate(startsAt, timeZone);
  const endDay = formatShortDate(endsAt, timeZone);
  const start = `${startDay} · ${formatTime(startsAt, timeZone)}`;
  return startDay === endDay
    ? `${start} – ${formatTime(endsAt, timeZone)}`
    : `${start} – ${endDay} · ${formatTime(endsAt, timeZone)}`;
}

// Timezones an organizer can pick for an event. West Africa first; the others cover diaspora shows.
export const EVENT_TIMEZONES = [
  { value: "Africa/Lagos", label: "West Africa Time (Lagos)" },
  { value: "Africa/Accra", label: "Ghana Time (Accra)" },
  { value: "Africa/Nairobi", label: "East Africa Time (Nairobi)" },
  { value: "Africa/Johannesburg", label: "South Africa Time (Johannesburg)" },
  { value: "Europe/London", label: "UK Time (London)" },
] as const;

// How far `timeZone` is ahead of UTC at a moment, in milliseconds.
function offsetAt(utcMs: number, timeZone: string): number {
  const parts = formatter(timeZone, {
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hourCycle: "h23",
  }).formatToParts(new Date(utcMs));
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const wallClock = Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"), part("second"));
  return wallClock - Math.floor(utcMs / 1000) * 1000;
}

// "2027-03-14" + "19:00" on a Lagos clock → the exact moment. Checked twice so a date on the
// other side of a daylight-saving change (London) still lands on the right hour.
export function zonedTimeToUtc(date: string, time: string, timeZone: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const wallClock = Date.UTC(year, month - 1, day, hour, minute);
  const first = wallClock - offsetAt(wallClock, timeZone);
  return new Date(wallClock - offsetAt(first, timeZone));
}

// The other way: a moment as the date and time inputs show it on that timezone's clock.
export function utcToZonedInputs(moment: Date, timeZone: string): { date: string; time: string } {
  const local = new Date(moment.getTime() + offsetAt(moment.getTime(), timeZone));
  const iso = local.toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}
