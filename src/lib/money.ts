// Amounts are stored as integers in minor units (kobo). These helpers are the only place they
// become display strings, so rounding and symbols stay consistent everywhere.

const formatters = new Map<string, Intl.NumberFormat>();

function formatter(currency: string, fractionDigits: number) {
  const key = `${currency}:${fractionDigits}`;
  let format = formatters.get(key);
  if (!format) {
    format = new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency,
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    });
    formatters.set(key, format);
  }
  return format;
}

// 1_000_000 kobo → "₦10,000"; 1_050 kobo → "₦10.50". Whole amounts drop the ".00".
export function formatMoney(minor: number, currency = "NGN"): string {
  const digits = minor % 100 === 0 ? 0 : 2;
  return formatter(currency, digits).format(minor / 100);
}

export const nairaToKobo = (naira: number) => Math.round(naira * 100);
