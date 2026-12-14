import { z } from "zod";

import { getDb } from "@/db";
import { currentAdmin } from "@/features/admin/current";
import { findDocument } from "@/features/admin/verifications";
import { cloudinaryConfig } from "@/features/media/config";
import { privateFileUrl } from "@/lib/cloudinary";
import { logger } from "@/lib/logger";

const query = z.object({ n: z.coerce.number().int().min(0).max(9), page: z.coerce.number().int().min(1).max(50) });

// Never stored by the browser or anything in between: these are identity documents.
const PRIVATE = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" };
const notFound = () => new Response("Not found.", { status: 404, headers: PRIVATE });

// One page of a verification document, as a JPEG, for admins only. The signed Cloudinary address
// stays on the server; everyone else gets the same 404 as any missing page.
export async function GET(request: Request, { params }: RouteContext<"/ocean/verifications/[verificationId]/document">) {
  const admin = await currentAdmin();
  if ("ok" in admin) return notFound();
  const { verificationId } = await params;
  const url = new URL(request.url);
  const input = query.safeParse({ n: url.searchParams.get("n"), page: url.searchParams.get("page") });
  if (!z.uuid().safeParse(verificationId).success || !input.success) return notFound();
  const config = cloudinaryConfig();
  const document = config && (await findDocument(getDb(), verificationId, input.data.n, input.data.page));
  if (!config || !document) return notFound();

  // PDFs are drawn as images page by page, so no admin ever opens the PDF itself.
  const transformation = `${document.format === "pdf" ? `pg_${input.data.page},` : ""}f_jpg,q_auto,c_limit,w_1600,h_1600`;
  const response = await fetch(privateFileUrl(config, document.publicId, transformation), { signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!response?.ok || !response.body) {
    logger.warn("Verification document not loaded", { verificationId, status: response?.status ?? null });
    return new Response("Document unavailable.", { status: 502, headers: PRIVATE });
  }
  return new Response(response.body, { headers: { ...PRIVATE, "content-type": "image/jpeg" } });
}
