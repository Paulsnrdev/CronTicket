import "server-only";

import { Resend } from "resend";

import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";

import type { EmailMessage } from "./templates";

let client: Resend | undefined;

// The only way the app sends email; callers never import Resend directly.
export async function sendEmail(message: EmailMessage): Promise<void> {
  const { RESEND_API_KEY, EMAIL_FROM, NODE_ENV } = env();

  if (!RESEND_API_KEY && NODE_ENV === "production") {
    // Never log the body here: verification and password-reset links work like passwords.
    logger.warn("Email not sent: RESEND_API_KEY unset", { subject: message.subject });
    return;
  }

  if (!RESEND_API_KEY) {
    // Development without a key: show the email in the terminal so links can be clicked.
    logger.info("Email (not sent: RESEND_API_KEY unset)", {
      to: message.to,
      subject: message.subject,
      body: message.text,
    });
    return;
  }

  client ??= new Resend(RESEND_API_KEY);
  const { error } = await client.emails.send({ from: EMAIL_FROM, ...message });
  if (error) {
    logger.error("Email send failed", { subject: message.subject, error: error.message });
    throw new AppError("UPSTREAM", "We couldn't send the email. Please try again.");
  }
}
