// Where to send someone after sign-in. Only same-site paths are allowed, so a crafted
// ?next= link can't bounce a freshly signed-in user to another site.
export function safeRedirectPath(value: string | null | undefined, fallback = "/account"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return fallback;
  }
  return value;
}
