// The public site URL for things built ahead of time (robots.txt, metadata defaults). Request-time
// code should use env().NEXT_PUBLIC_APP_URL, which is validated. The fallback only applies to
// builds without the variable (unset or blank), such as CI.
export const SITE_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
