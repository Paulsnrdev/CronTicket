import { z } from "zod";

import { getDb } from "@/db";
import { paymentDeps } from "@/features/payments/deps";
import { expireReservation } from "@/features/payments/expiry";
import { jsonOk, withErrorHandling } from "@/lib/api-response";
import { AppError } from "@/lib/errors";
import { jobSignatureValid } from "@/lib/jobs";

const releaseSchema = z.object({ reservationId: z.uuid() });

// QStash deliveries. Each must carry QStash's signature for this exact URL; an error answers 5xx
// and QStash retries.
export const POST = withErrorHandling(async (request, { params }: RouteContext<"/api/jobs/[job]">, requestId) => {
  const { job } = await params;
  const rawBody = await request.text();
  if (job !== "release-reservation" || !(await jobSignatureValid(job, request.headers.get("upstash-signature"), rawBody))) {
    throw new AppError("NOT_FOUND", "Not found.");
  }

  const body = releaseSchema.safeParse(JSON.parse(rawBody));
  if (!body.success) throw new AppError("VALIDATION_ERROR", "Invalid job body.");
  await expireReservation(getDb(), paymentDeps(), body.data.reservationId, new Date());
  return jsonOk({ done: true }, requestId);
});
