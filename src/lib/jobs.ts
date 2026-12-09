import "server-only";

import { Client, Receiver } from "@upstash/qstash";

import { env } from "@/lib/env";
import { logger } from "@/lib/logger";

// Background jobs through Upstash QStash: it calls POST /api/jobs/<name> later, signed, and
// retries on failure. QStash can't reach localhost, so without QSTASH_TOKEN (development only;
// production requires it) jobs are logged and skipped. Everything they do has a fallback:
// expired holds are also swept on the next reservation.
export type JobName = "release-reservation";

const jobUrl = (name: JobName) => new URL(`/api/jobs/${name}`, env().NEXT_PUBLIC_APP_URL).toString();

export async function enqueueJob(name: JobName, body: Record<string, string>, delaySeconds = 0): Promise<void> {
  const { QSTASH_TOKEN } = env();
  if (!QSTASH_TOKEN) {
    logger.info("Job not queued: QSTASH_TOKEN unset", { name });
    return;
  }
  await new Client({ token: QSTASH_TOKEN }).publishJSON({ url: jobUrl(name), body, delay: delaySeconds, retries: 3 });
}

// True only for a delivery QStash signed for this exact job URL.
export async function jobSignatureValid(name: JobName, signature: string | null, rawBody: string): Promise<boolean> {
  const { QSTASH_CURRENT_SIGNING_KEY, QSTASH_NEXT_SIGNING_KEY } = env();
  if (!signature || !QSTASH_CURRENT_SIGNING_KEY || !QSTASH_NEXT_SIGNING_KEY) return false;
  const receiver = new Receiver({ currentSigningKey: QSTASH_CURRENT_SIGNING_KEY, nextSigningKey: QSTASH_NEXT_SIGNING_KEY });
  return receiver.verify({ signature, body: rawBody, url: jobUrl(name) }).catch(() => false);
}
