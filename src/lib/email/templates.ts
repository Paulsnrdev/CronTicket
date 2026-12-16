// Transactional email content. Plain HTML with inline styles, which every mail client renders.

export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments?: { filename: string; content: Buffer }[];
};

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

function layout(heading: string, paragraphs: string[], action?: { label: string; url: string }) {
  const body = paragraphs.map((p) => `<p style="margin:0 0 16px">${escapeHtml(p).replaceAll("\n", "<br>")}</p>`).join("");
  const button = action
    ? `<p style="margin:24px 0"><a href="${escapeHtml(action.url)}" style="background:#c2410c;color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block">${escapeHtml(action.label)}</a></p>
       <p style="margin:0 0 16px;font-size:13px;color:#666666">If the button doesn't work, paste this link into your browser:<br>${escapeHtml(action.url)}</p>`
    : "";

  return `<!doctype html><html><body style="margin:0;background:#f5f5f5;font-family:Arial,Helvetica,sans-serif;color:#171717">
  <div style="max-width:520px;margin:0 auto;padding:32px 24px">
    <p style="font-weight:700;font-size:18px;margin:0 0 24px">CronTicket</p>
    <h1 style="font-size:22px;margin:0 0 16px">${escapeHtml(heading)}</h1>
    ${body}${button}
    <p style="margin:32px 0 0;font-size:12px;color:#666666">Discover. Book. Attend.</p>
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

export type OrderConfirmation = {
  to: string;
  buyerName: string;
  eventTitle: string;
  when: string;
  where: string;
  // "2 × Regular"
  ticketLines: string[];
  reference: string;
  total: string;
  // Online events only: shown to ticket holders and nowhere public.
  onlineUrl: string | null;
  minAge: number | null;
  refundPolicy: string;
  orderUrl: string;
  pdf: { filename: string; content: Buffer };
};

export function orderConfirmationMessage(order: OrderConfirmation): EmailMessage {
  const lines = [
    `Hi ${order.buyerName},`,
    `${order.eventTitle}\n${order.when}\n${order.where}`,
    `${order.ticketLines.join(", ")} · Order ${order.reference} · ${order.total}`,
    "Your tickets are attached as a PDF. You can also open them any time from the button below. Show the QR code at the entrance: each one admits one person, once, so don't share it.",
    ...(order.onlineUrl ? [`Join online: ${order.onlineUrl}`] : []),
    ...(order.minAge ? [`${order.minAge}+ only. You may be asked for ID at the door.`] : []),
    `Refund policy: ${order.refundPolicy}`,
    "Keep this email: the button works without an account. Anyone with it can see these tickets.",
  ];
  return {
    to: order.to,
    subject: `Your tickets for ${order.eventTitle}`,
    html: layout("You're going!", lines, { label: "View your tickets", url: order.orderUrl }),
    text: text(lines, order.orderUrl),
    attachments: [order.pdf],
  };
}

export function ticketTransferMessage(transfer: {
  to: string;
  senderName: string;
  eventTitle: string;
  when: string;
  tierName: string;
  url: string;
}): EmailMessage {
  const lines = [
    `${transfer.senderName} sent you a ticket on CronTicket.`,
    `${transfer.eventTitle}\n${transfer.when}\n${transfer.tierName}`,
    "To accept it, open the link and sign in with this email address (or create a free account with it). The link works for 72 hours, or until the event starts.",
    "Once you accept, the ticket and its QR code are yours, and the copy the sender had stops working.",
    "Not expecting this? Ignore this email and nothing happens.",
  ];
  return {
    to: transfer.to,
    subject: `${transfer.senderName} sent you a ticket for ${transfer.eventTitle}`,
    html: layout("You've been sent a ticket", lines, { label: "Accept the ticket", url: transfer.url }),
    text: text(lines, transfer.url),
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

// Sent whenever a payout account is added, so a stranger with someone's login can't quietly
// redirect their earnings. New accounts wait 24 hours before they can receive a payout.
export function payoutAccountAddedMessage(account: {
  to: string;
  name: string;
  bankName: string;
  accountName: string;
  last4: string;
  url: string;
}): EmailMessage {
  const lines = [
    `Hi ${account.name},`,
    `A bank account was added to your CronTicket organizer profile for payouts:\n${account.accountName}\n${account.bankName}, ending ${account.last4}`,
    "For your security, it can receive payouts 24 hours from now.",
    "If you didn't add it, remove it from your wallet straight away and change your password, then contact us.",
  ];
  return {
    to: account.to,
    subject: "A payout account was added to your CronTicket profile",
    html: layout("New payout account", lines, { label: "Review your payout accounts", url: account.url }),
    text: text(lines, account.url),
  };
}

export function scannerInviteMessage(invite: {
  to: string;
  organizerName: string;
  eventTitle: string;
  when: string;
  expires: string;
  url: string;
}): EmailMessage {
  const lines = [
    `${invite.organizerName} invited you to scan tickets at the door for:`,
    `${invite.eventTitle}\n${invite.when}`,
    `To accept, open the link and sign in with this email address (or create a free account with it). The invitation works until ${invite.expires}.`,
    "Not expecting this? Ignore this email and nothing happens.",
  ];
  return {
    to: invite.to,
    subject: `Scan tickets for ${invite.eventTitle}`,
    html: layout("You're invited to scan tickets", lines, { label: "Accept the invitation", url: invite.url }),
    text: text(lines, invite.url),
  };
}

type EventDecision = "approved" | "rejected" | "suspended" | "reinstated";

const DECISION: Record<EventDecision, { subject: string; heading: string; body: string }> = {
  approved: { subject: "is live", heading: "Your event is live", body: "We've approved it. It's now on CronTicket and tickets are on sale." },
  rejected: { subject: "needs changes", heading: "Your event needs changes", body: "We couldn't approve it yet. Update it and submit it again." },
  suspended: { subject: "has been suspended", heading: "Your event was suspended", body: "We've taken it off CronTicket and stopped sales. Tickets already sold stay valid." },
  reinstated: { subject: "is live again", heading: "Your event is live again", body: "We've lifted the suspension. It's back on CronTicket and on sale." },
};

// A review decision on an event, to the organizer's contact email.
export function eventDecisionMessage(decision: {
  to: string;
  organizerName: string;
  eventTitle: string;
  outcome: EventDecision;
  reason: string | null;
  url: string;
}): EmailMessage {
  const copy = DECISION[decision.outcome];
  const lines = [`Hi ${decision.organizerName},`, `${decision.eventTitle}\n${copy.body}`];
  if (decision.reason) lines.push(`Our note: ${decision.reason}`);
  return {
    to: decision.to,
    subject: `${decision.eventTitle} ${copy.subject}`,
    html: layout(copy.heading, lines, { label: "Open your event", url: decision.url }),
    text: text(lines, decision.url),
  };
}

// An admin's decision on an organizer's verification documents.
export function verificationDecisionMessage(decision: { to: string; name: string; approved: boolean; reason: string | null; url: string }): EmailMessage {
  const heading = decision.approved ? "Your organizer profile is verified" : "Your verification wasn't approved";
  const lines = [
    `Hi ${decision.name},`,
    decision.approved
      ? "You can now request payouts from your wallet, and your events show a verified badge."
      : "We couldn't verify you from the ID you sent. You can send it again from your profile.",
  ];
  if (decision.reason) lines.push(`Our note: ${decision.reason}`);
  return {
    to: decision.to,
    subject: heading,
    html: layout(heading, lines, { label: decision.approved ? "Open your wallet" : "Open your profile", url: decision.url }),
    text: text(lines, decision.url),
  };
}

type PayoutOutcome = "paid" | "failed" | "rejected";

const PAYOUT_OUTCOME: Record<PayoutOutcome, { subject: string; heading: string; body: string }> = {
  paid: { subject: "is on its way", heading: "Your payout has been sent", body: "We've sent it to your bank. Most banks show it within minutes; some take until the next business day." },
  failed: { subject: "didn't go through", heading: "Your payout didn't go through", body: "The bank transfer failed, so the money is back in your available balance. Check the account details, then request it again." },
  rejected: { subject: "wasn't approved", heading: "Your payout wasn't approved", body: "The money is back in your available balance." },
};

export function payoutUpdateMessage(payout: {
  to: string;
  name: string;
  reference: string;
  amount: string;
  account: string;
  outcome: PayoutOutcome;
  reason: string | null;
  url: string;
}): EmailMessage {
  const copy = PAYOUT_OUTCOME[payout.outcome];
  const lines = [`Hi ${payout.name},`, `Payout ${payout.reference}: ${payout.amount} to ${payout.account}.`, copy.body];
  if (payout.reason) lines.push(`Reason: ${payout.reason}`);
  return {
    to: payout.to,
    subject: `Your ${payout.amount} payout ${copy.subject}`,
    html: layout(copy.heading, lines, { label: "Open your wallet", url: payout.url }),
    text: text(lines, payout.url),
  };
}

// To the buyer, once Paystack has accepted a refund of their tickets.
export function refundStartedMessage(refund: { to: string; name: string; reference: string; amount: string; url: string }): EmailMessage {
  const lines = [
    `Hi ${refund.name},`,
    `We're refunding ${refund.amount} for order ${refund.reference}, the ticket price. Fees aren't refundable.`,
    "The tickets on this order are no longer valid. The money goes back to the card or account you paid with. Banks usually take 5 to 10 working days to show it on your statement.",
  ];
  return {
    to: refund.to,
    subject: `Your ${refund.amount} refund is on its way`,
    html: layout("Your refund has started", lines, { label: "View your order", url: refund.url }),
    text: text(lines, refund.url),
  };
}

// To the buyer, when an admin declines their refund request.
export function refundDeclinedMessage(refund: { to: string; name: string; reference: string; note: string; url: string }): EmailMessage {
  const lines = [`Hi ${refund.name},`, `We couldn't approve your refund request for order ${refund.reference}. Your tickets are still valid.`, `Our note: ${refund.note}`];
  return {
    to: refund.to,
    subject: `Your refund request for ${refund.reference}`,
    html: layout("Your refund request wasn't approved", lines, { label: "View your order", url: refund.url }),
    text: text(lines, refund.url),
  };
}

// The day before an event, to each buyer of a paid order (account holders who turned reminders
// off are skipped before this is built).
export function eventReminderMessage(reminder: {
  to: string;
  buyerName: string;
  eventTitle: string;
  when: string;
  where: string;
  onlineUrl: string | null;
  orderUrl: string;
  hasAccount: boolean;
}): EmailMessage {
  const lines = [
    `Hi ${reminder.buyerName},`,
    `${reminder.eventTitle} is coming up.\n${reminder.when}\n${reminder.where}`,
    ...(reminder.onlineUrl ? [`Join online: ${reminder.onlineUrl}`] : []),
    "Have your QR codes ready at the entrance: open them from the button below, or use the PDF from your confirmation email.",
    ...(reminder.hasAccount ? ["You can turn off event reminders in your CronTicket account settings."] : []),
  ];
  return {
    to: reminder.to,
    subject: `Reminder: ${reminder.eventTitle}`,
    html: layout("See you soon", lines, { label: "View your tickets", url: reminder.orderUrl }),
    text: text(lines, reminder.orderUrl),
  };
}
