// The public site URL for things built ahead of time (robots.txt, metadata defaults). Request-time
// code should use env().NEXT_PUBLIC_APP_URL, which is validated. The fallback only applies to
// builds without the variable (unset or blank), such as CI.
export const SITE_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

// Who runs CronTicket and how to reach them: shown on the Contact, Help, Terms and Privacy pages.
export const SUPPORT_EMAIL = "cronticket@gmail.com";
// The registered business name, as on the CAC certificate.
export const LEGAL_NAME = "CRON TICKET";
// When the Terms and Privacy text last changed. Update it with every change to either page.
export const LEGAL_UPDATED = "15 December 2026";
