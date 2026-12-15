// Better Auth error codes → what we tell the user. Unknown codes get a generic message.
const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "Email or password is incorrect.",
  BANNED_USER: "This account has been suspended. Contact support if you think this is a mistake.",
  PASSWORD_TOO_SHORT: "Use at least 8 characters.",
  PASSWORD_TOO_LONG: "Use 128 characters or fewer.",
  INVALID_PASSWORD: "Your current password is incorrect.",
  // Also arrive as ?error= on the verify-email and reset-password redirects.
  INVALID_TOKEN: "This link is invalid or has already been used. Request a new one.",
  TOKEN_EXPIRED: "This link has expired. Request a new one.",
  // Deleting an account without a password needs a sign-in from the last day.
  SESSION_EXPIRED: "For your security, sign out and sign in again, then try once more.",
};

const GENERIC = "Something went wrong. Please try again.";

export function authErrorMessage(error: { code?: string; status?: number } | null | undefined): string {
  if (!error) return GENERIC;
  if (error.status === 429) return "Too many attempts. Wait a minute and try again.";
  return (error.code && MESSAGES[error.code]) || GENERIC;
}
