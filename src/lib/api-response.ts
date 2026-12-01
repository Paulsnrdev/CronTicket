import "server-only";

import { unstable_rethrow } from "next/navigation";

import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";

// Every route handler response uses one envelope:
//   success → { data, meta: { requestId } }
//   failure → { error: { code, message, requestId, fields? } }

function headers(requestId: string): HeadersInit {
  return { "X-Request-Id": requestId, "Cache-Control": "private, no-store" };
}

export function jsonOk(data: unknown, requestId: string, status = 200): Response {
  return Response.json({ data, meta: { requestId } }, { status, headers: headers(requestId) });
}

export function jsonError(error: unknown, requestId: string): Response {
  if (error instanceof AppError) {
    return Response.json(
      { error: { code: error.code, message: error.message, requestId, fields: error.fields } },
      { status: error.status, headers: headers(requestId) },
    );
  }

  // Unknown errors are bugs: log the detail, show the client nothing internal.
  logger.error("Unhandled route error", { requestId, error });
  return Response.json(
    { error: { code: "INTERNAL", message: "Something went wrong. Please try again.", requestId } },
    { status: 500, headers: headers(requestId) },
  );
}

type Handler<Ctx> = (request: Request, context: Ctx, requestId: string) => Promise<Response>;

// Wraps a route handler so every response carries a request id and no error escapes unformatted.
export function withErrorHandling<Ctx>(handler: Handler<Ctx>) {
  return async (request: Request, context: Ctx): Promise<Response> => {
    const requestId = crypto.randomUUID();
    try {
      return await handler(request, context, requestId);
    } catch (error) {
      // Next signals prerender bailouts, redirects and notFound() by throwing; let those through.
      unstable_rethrow(error);
      return jsonError(error, requestId);
    }
  };
}
