// Transactional email content. Plain HTML with inline styles, which every mail client renders.

export type EmailMessage = { to: string; subject: string; html: string; text: string };

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

function layout(heading: string, paragraphs: string[], action?: { label: string; url: string }) {
  const body = paragraphs.map((p) => `<p style="margin:0 0 16px">${escapeHtml(p)}</p>`).join("");
  const button = action
    ? `<p style="margin:24px 0"><a href="${escapeHtml(action.url)}" style="background:#2563eb;color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block">${escapeHtml(action.label)}</a></p>
       <p style="margin:0 0 16px;font-size:13px;color:#64748b">If the button doesn't work, paste this link into your browser:<br>${escapeHtml(action.url)}</p>`
    : "";

  return `<!doctype html><html><body style="margin:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
  <div style="max-width:520px;margin:0 auto;padding:32px 24px">
    <p style="font-weight:700;font-size:18px;margin:0 0 24px">CronTicket</p>
    <h1 style="font-size:22px;margin:0 0 16px">${escapeHtml(heading)}</h1>
    ${body}${button}
    <p style="margin:32px 0 0;font-size:12px;color:#64748b">Discover. Book. Attend.</p>
  </div></body></html>`;
}

function text(paragraphs: string[], url?: string) {
  return [...paragraphs, url ?? ""].filter(Boolean).join("\n\n");
}

export function verifyEmailMessage(to: string, name: string, url: string): EmailMessage {
  const lines = [
    `Hi ${name},`,
    "Confirm your email address to finish setting up your CronTicket account. The link expires in 24 hours.",
  ];
  return {
    to,
    subject: "Confirm your email address",
    html: layout("Confirm your email", lines, { label: "Confirm email", url }),
    text: text(lines, url),
  };
}

export function resetPasswordMessage(to: string, name: string, url: string): EmailMessage {
  const lines = [
    `Hi ${name},`,
    "We received a request to reset your CronTicket password. The link expires in 30 minutes.",
    "If you didn't ask for this, ignore this email; your password stays the same.",
  ];
  return {
    to,
    subject: "Reset your password",
    html: layout("Reset your password", lines, { label: "Choose a new password", url }),
    text: text(lines, url),
  };
}

export function newsletterConfirmMessage(to: string, url: string): EmailMessage {
  const lines = [
    "Confirm that you'd like CronTicket's newsletter: new events, early tickets and offers near you.",
    "If you didn't sign up, ignore this email and you won't hear from us.",
  ];
  return {
    to,
    subject: "Confirm your newsletter subscription",
    html: layout("Confirm your subscription", lines, { label: "Yes, subscribe me", url }),
    text: text(lines, url),
  };
}

// Sent instead of an error when someone registers with an email that already has an
// account, so the sign-up form never reveals which emails are registered.
export function existingAccountMessage(to: string, name: string, loginUrl: string): EmailMessage {
  const lines = [
    `Hi ${name},`,
    "Someone tried to create a CronTicket account with this email address, but you already have one.",
    "If it was you, sign in instead. If you've forgotten your password, you can reset it from the sign-in page.",
  ];
  return {
    to,
    subject: "You already have a CronTicket account",
    html: layout("You already have an account", lines, { label: "Sign in", url: loginUrl }),
    text: text(lines, loginUrl),
  };
}
