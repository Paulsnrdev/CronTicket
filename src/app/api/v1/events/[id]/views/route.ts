import { NextResponse } from "next/server";
import { z } from "zod";

import { recordView } from "@/features/discovery/views";
import { logger } from "@/lib/logger";
import { clientIp, rateLimit } from "@/lib/rate-limit";

// Fire-and-forget view counter for Trending (see ViewBeacon). Always answers 204: the browser
// ignores the response, and a failure here must never surface to a visitor.
export async function POST(_request: Request, { params }: RouteContext<"/api/v1/events/[id]/views">) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return new NextResponse(null, { status: 204 });

  try {
    const ip = await clientIp();
    if (await rateLimit("views", ip, 60, "1 m")) await recordView(id, ip);
  } catch (error) {
    logger.warn("View not recorded", { error: String(error) });
  }
  return new NextResponse(null, { status: 204 });
}
