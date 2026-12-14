import { z } from "zod";

const note = (min: number, message: string) => z.object({ note: z.string().trim().min(min, message).max(1000) });

// A buyer's reason for asking, read by the admin deciding.
export const refundRequestSchema = note(10, "Tell us why, in a sentence or two.");
// An admin's reason for refunding, kept on the refund and in the audit log.
export const refundReasonSchema = note(3, "Say why, for the audit log.");
// Why a request was declined: emailed to the buyer.
export const declineSchema = note(10, "Tell the buyer why, in a sentence or two.");

export const orderReferenceSchema = z.string().trim().toUpperCase().regex(/^CT-[2-9A-Z]{8}$/);
