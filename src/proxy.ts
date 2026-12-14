import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

// Fast response when there's no session cookie at all. This is UX only: the real check
// (is the session valid, is the role allowed) runs in each area's layout and in every action.
export function proxy(request: NextRequest) {
  if (getSessionCookie(request)) return NextResponse.next();

  // The admin sign-in page, only while ADMIN_EMAIL is set; otherwise it's a 404 like the rest.
  if (request.nextUrl.pathname === "/ocean/login" && process.env.ADMIN_EMAIL) return NextResponse.next();

  // Signed-out visitors get the same real 404 as /admin. The layout can't do this alone: its
  // check streams inside <Suspense>, after a 200 status has already been sent.
  if (request.nextUrl.pathname.startsWith("/ocean")) {
    return NextResponse.rewrite(new URL("/_ocean-not-found", request.url));
  }

  const login = new URL("/login", request.url);
  login.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/account/:path*", "/organizer/:path*", "/ocean/:path*", "/scan/:path*"],
};
