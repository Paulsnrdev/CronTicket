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
